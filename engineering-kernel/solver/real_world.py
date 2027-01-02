"""Opt-in, deterministic real-world variations for the circuit solver."""

from dataclasses import dataclass
import hashlib
import math
import random

from common import fmt_si


_DEFAULT_TOLERANCE = {
    "R": 0.05,
    "C": 0.20,
    "L": 0.10,
    "V": 0.01,
    "I": 0.01,
    "D": 0.05,
    "ZENER": 0.05,
}
_BOLTZMANN = 1.380649e-23
_DEFAULT_TEMPCO_PPM = {
    "R": 100.0,
    "C": 300.0,
    "L": 200.0,
    "V": 50.0,
    "D": -2000.0,
}
_MATERIAL_TEMPCO_PPM = {
    "copper": 3930.0,
    "tinned_copper": 3900.0,
    "silver": 3800.0,
    "aluminum": 4030.0,
    "nichrome": 170.0,
    "carbon_film": -500.0,
    "metal_film": 50.0,
    "brass": 1900.0,
    "steel": 3000.0,
}


def _as_bool(value, default):
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return value != 0
    if isinstance(value, str):
        normalized = value.strip().lower()
        if normalized in ("true", "1", "yes", "on"):
            return True
        if normalized in ("false", "0", "no", "off"):
            return False
    return default


def _finite_nonnegative(value, default):
    try:
        result = float(value)
    except (TypeError, ValueError):
        return default
    return result if math.isfinite(result) and result >= 0.0 else default


@dataclass(frozen=True)
class RealWorldConfig:
    """Settings for opt-in physical tolerances, instrument loading, and noise."""

    include_real_world: bool = False
    enable_noise: bool = True
    enable_tolerance: bool = True
    enable_thermal_drift: bool = True
    enable_instrument_loading: bool = True
    enable_switch_bounce: bool = True
    seed: int | None = None
    ambient_temp_c: float = 25.0
    mains_freq_hz: float = 50.0
    mains_hum_vrms: float = 0.015
    bandwidth_hz: float = 1e6
    resistor_tolerance: float = 0.05
    capacitor_tolerance: float = 0.10
    inductor_tolerance: float = 0.10
    voltage_tolerance: float = 0.01
    current_tolerance: float = 0.01
    noise_std_v: float = 1e-6
    noise_std_a: float = 1e-6
    meter_input_resistance_ohm: float = 10e6
    meter_burden_resistance_ohm: float = 1.0
    thermal_resistance_c_per_w: float = 120.0
    thermal_time_constant_s: float = 2.0
    dmm_ammeter_10a_burden_ohm: float = 0.05
    probe_input_resistance_ohm: float = 1e6
    probe_10x_input_resistance_ohm: float = 10e6
    mains_coupling_resistance_ohm: float = 10e6

    @classmethod
    def from_payload(cls, payload):
        payload = payload if isinstance(payload, dict) else {}
        nested = next((
            payload[key] for key in ("real_world_config", "realWorldConfig", "real_world", "realWorld")
            if isinstance(payload.get(key), dict)
        ), {})
        include = _as_bool(
            payload.get("include_real_world", payload.get("includeRealWorld", nested.get("include_real_world", nested.get("includeRealWorld", False)))),
            False,
        )
        defaults = cls()
        enable_noise = _as_bool(
            nested.get("enable_noise", nested.get("enableNoise", defaults.enable_noise)),
            defaults.enable_noise,
        )
        enable_tolerance = _as_bool(
            nested.get("enable_tolerance", nested.get("enableTolerance", defaults.enable_tolerance)),
            defaults.enable_tolerance,
        )
        enable_thermal_drift = _as_bool(
            nested.get("enable_thermal_drift", nested.get("enableThermalDrift", defaults.enable_thermal_drift)),
            defaults.enable_thermal_drift,
        )
        enable_switch_bounce = _as_bool(
            nested.get("enable_switch_bounce", nested.get("enableSwitchBounce", defaults.enable_switch_bounce)),
            defaults.enable_switch_bounce,
        )
        enable_instrument_loading = _as_bool(
            nested.get("enable_instrument_loading", nested.get("enableInstrumentLoading", include)),
            include,
        )

        def setting(snake, camel, default):
            value = nested.get(snake, nested.get(camel, default))
            return _finite_nonnegative(value, default)

        try:
            raw_seed = nested.get("seed", payload.get("seed", defaults.seed))
            seed = int(raw_seed) if raw_seed is not None else None
        except (TypeError, ValueError, OverflowError):
            seed = defaults.seed

        tolerance_names = (
            ("resistor_tolerance", "resistorTolerance", defaults.resistor_tolerance),
            ("capacitor_tolerance", "capacitorTolerance", defaults.capacitor_tolerance),
            ("inductor_tolerance", "inductorTolerance", defaults.inductor_tolerance),
            ("voltage_tolerance", "voltageTolerance", defaults.voltage_tolerance),
            ("current_tolerance", "currentTolerance", defaults.current_tolerance),
        )
        tolerances = {}
        for snake, camel, default in tolerance_names:
            value = setting(snake, camel, default)
            tolerances[snake] = min(1.0, value / 100.0 if value > 1.0 else value)

        return cls(
            include_real_world=include,
            enable_noise=enable_noise,
            enable_tolerance=enable_tolerance,
            enable_thermal_drift=enable_thermal_drift,
            enable_instrument_loading=enable_instrument_loading,
            enable_switch_bounce=enable_switch_bounce,
            seed=seed,
            ambient_temp_c=max(
                -273.15,
                min(2000.0, _finite_value(
                    nested.get("ambient_temp_c", nested.get("ambientTempC", defaults.ambient_temp_c)),
                    defaults.ambient_temp_c,
                )),
            ),
            mains_freq_hz=_finite_nonnegative(
                nested.get("mains_freq_hz", nested.get("mainsFreqHz", defaults.mains_freq_hz)),
                defaults.mains_freq_hz,
            ),
            mains_hum_vrms=setting("mains_hum_vrms", "mainsHumVrms", defaults.mains_hum_vrms),
            bandwidth_hz=max(1.0, setting("bandwidth_hz", "bandwidthHz", defaults.bandwidth_hz)),
            **tolerances,
            noise_std_v=setting("noise_std_v", "noiseStdV", defaults.noise_std_v),
            noise_std_a=setting("noise_std_a", "noiseStdA", defaults.noise_std_a),
            meter_input_resistance_ohm=max(
                1.0,
                setting(
                    "meter_input_resistance_ohm",
                    "meterInputResistanceOhm",
                    defaults.meter_input_resistance_ohm,
                ),
            ),
            meter_burden_resistance_ohm=max(
                0.0,
                setting(
                    "meter_burden_resistance_ohm",
                    "meterBurdenResistanceOhm",
                    defaults.meter_burden_resistance_ohm,
                ),
            ),
            thermal_resistance_c_per_w=setting("thermal_resistance_c_per_w", "thermalResistanceCPerW", defaults.thermal_resistance_c_per_w),
            thermal_time_constant_s=max(1e-6, setting("thermal_time_constant_s", "thermalTimeConstantS", defaults.thermal_time_constant_s)),
            dmm_ammeter_10a_burden_ohm=setting("dmm_ammeter_10a_burden_ohm", "dmmAmmeter10aBurdenOhm", defaults.dmm_ammeter_10a_burden_ohm),
            probe_input_resistance_ohm=max(1.0, setting("probe_input_resistance_ohm", "probeInputResistanceOhm", defaults.probe_input_resistance_ohm)),
            probe_10x_input_resistance_ohm=max(1.0, setting("probe_10x_input_resistance_ohm", "probe10xInputResistanceOhm", defaults.probe_10x_input_resistance_ohm)),
            mains_coupling_resistance_ohm=max(1.0, setting("mains_coupling_resistance_ohm", "mainsCouplingResistanceOhm", defaults.mains_coupling_resistance_ohm)),
        )


def _component_tolerance(component, config):
    kind = str(component.get("type", "")).upper()
    defaults = {
        "R": config.resistor_tolerance,
        "C": config.capacitor_tolerance,
        "L": config.inductor_tolerance,
        "V": config.voltage_tolerance,
        "I": config.current_tolerance,
        "D": 0.05,
        "ZENER_MODEL": 0.05,
    }
    if not config.enable_tolerance:
        return 0.0 if kind in defaults else None
    if kind in ("DIODE_MODEL", "LED_MODEL"):
        kind = "D"
    elif kind == "ZENER_DIODE":
        kind = "ZENER_MODEL"
    if kind not in defaults:
        return None
    cid = str(component.get("id", ""))
    if cid.startswith("__") or cid.endswith(("_RINT", "_ESR", "_DCR", "_DRV")):
        return None
    props = component.get("properties") if isinstance(component.get("properties"), dict) else {}
    raw = component.get("tolerance", props.get("tolerance"))
    percent = component.get("tolerancePct", props.get("tolerancePct"))
    if percent is None:
        percent = component.get("tolerancePercent", props.get("tolerancePercent"))
    if percent is not None:
        raw = percent
    if raw is None:
        return defaults[kind]
    tolerance = _finite_nonnegative(raw, defaults[kind])
    return min(1.0, tolerance / 100.0 if tolerance > 1.0 else tolerance)


def _bounded_gaussian_fraction(seed, component_id, tolerance):
    if tolerance <= 0:
        return 0.0
    digest = hashlib.sha256(f"{seed}:{component_id}".encode("utf-8")).digest()
    rng = random.Random(int.from_bytes(digest[:8], "big"))
    sigma = tolerance / 3.0
    for _ in range(16):
        sample = rng.gauss(0.0, sigma)
        if abs(sample) <= tolerance:
            return sample
    return max(-tolerance, min(tolerance, sample))


def component_tempco_ppm(component):
    props = component.get("properties") if isinstance(component.get("properties"), dict) else {}
    explicit = component.get("tempco_ppm", props.get("tempco_ppm", props.get("tempcoPpm")))
    if explicit is not None:
        return _finite_value(explicit, 0.0)
    material = str(
        component.get("material", props.get("material", props.get("resistorType", "")))
    ).strip().lower().replace("-", "_").replace(" ", "_")
    if material in _MATERIAL_TEMPCO_PPM:
        return _MATERIAL_TEMPCO_PPM[material]
    return _DEFAULT_TEMPCO_PPM.get(str(component.get("type", "")).upper(), 0.0)


def johnson_noise_current_rms(resistance_ohm, temperature_c, bandwidth_hz):
    resistance = max(1e-12, float(resistance_ohm))
    temperature_k = max(0.0, float(temperature_c) + 273.15)
    bandwidth = max(0.0, float(bandwidth_hz))
    return math.sqrt(4.0 * _BOLTZMANN * temperature_k * bandwidth / resistance)


def _component_rng(seed, component_id):
    digest = hashlib.sha256(f"{seed}:{component_id}:thermal".encode("utf-8")).digest()
    return random.Random(int.from_bytes(digest[:8], "big"))


def build_transient_noise_sources(
    components,
    cfg,
    time_s,
    dt,
    temperatures,
    rngs,
    previous_branches=None,
    probes=None,
):
    """Stamp timestep-bounded Johnson/shot noise and high-impedance mains coupling."""
    if not (cfg and cfg.include_real_world and cfg.enable_noise):
        return []
    nyquist = 0.5 / max(1e-12, dt)
    bandwidth = min(cfg.bandwidth_hz, nyquist)
    sources = []
    nodes = set()
    node_conductance = {}
    stiff_nodes = set()
    for index, component in enumerate(components):
        kind = str(component.get("type", "")).upper()
        n1, n2 = str(component.get("n1", "0")), str(component.get("n2", "0"))
        if n1 != "0":
            nodes.add(n1)
        if n2 != "0":
            nodes.add(n2)
        if kind in ("V", "E"):
            stiff_nodes.update((n1, n2))
        if kind == "R":
            conductance = 1.0 / max(1e-12, float(component.get("value", 0.0)))
            node_conductance[n1] = node_conductance.get(n1, 0.0) + conductance
            node_conductance[n2] = node_conductance.get(n2, 0.0) + conductance
        if kind == "R":
            resistance = max(1e-12, float(component.get("value", 0.0)))
            temperature = temperatures.get(str(component.get("id", "")), cfg.ambient_temp_c)
            sigma = johnson_noise_current_rms(resistance, temperature, bandwidth)
            if sigma > 0:
                cid = str(component.get("id", index))
                rng = rngs.setdefault(cid, _component_rng(cfg.seed, cid))
                sources.append({
                    "id": f"__RW_JN_{index}__",
                    "type": "I",
                    "n1": n1,
                    "n2": n2,
                    "value": rng.gauss(0.0, sigma),
                })
        elif kind in (
            "DIODE_MODEL", "LED_MODEL", "ZENER_MODEL",
            "BJT_NPN_MODEL", "BJT_PNP_MODEL",
        ):
            component_id = str(component.get("id", ""))
            if kind in ("BJT_NPN_MODEL", "BJT_PNP_MODEL"):
                branch = (previous_branches or {}).get(f"{component_id}__BE_R", {})
                n1 = str(component.get("base", n1))
                n2 = str(component.get("emitter", n2))
            else:
                branch = (previous_branches or {}).get(component_id, {})
            current = abs(float(branch.get("i", branch.get("current_n1_to_n2", 0.0))))
            sigma = math.sqrt(max(0.0, 2.0 * 1.602176634e-19 * current * bandwidth))
            if sigma > 0:
                cid = str(component.get("id", index))
                rng = rngs.setdefault(cid, _component_rng(cfg.seed, cid))
                sources.append({
                    "id": f"__RW_SHOT_{index}__",
                    "type": "I",
                    "n1": n1,
                    "n2": n2,
                    "value": rng.gauss(0.0, sigma),
                })

    for probe in probes or ():
        if isinstance(probe, dict):
            node_id = str(probe.get("nodeId", ""))
            if node_id and node_id != "0":
                nodes.add(node_id)

    hum_amplitude = math.sqrt(2.0) * cfg.mains_hum_vrms
    if hum_amplitude > 0 and cfg.mains_freq_hz > 0:
        hum_voltage = hum_amplitude * math.sin(2.0 * math.pi * cfg.mains_freq_hz * time_s)
        high_z_nodes = [
            node_id for node_id in sorted(nodes)
            if node_id not in stiff_nodes and node_conductance.get(node_id, 0.0) <= 1e-5
        ]
        for index, node_id in enumerate(high_z_nodes):
            source_node = f"__RW_MAINS_NODE_{index}__"
            sources.extend((
                {
                    "id": f"__RW_MAINS_V_{index}__",
                    "type": "V",
                    "n1": source_node,
                    "n2": "0",
                    "value": hum_voltage,
                },
                {
                    "id": f"__RW_MAINS_R_{index}__",
                    "type": "R",
                    "n1": source_node,
                    "n2": node_id,
                    "value": cfg.mains_coupling_resistance_ohm,
                },
            ))
    return sources


def update_thermal_temperatures(components, branches, temperatures, dt, cfg):
    if not (cfg and cfg.include_real_world and cfg.enable_thermal_drift):
        return temperatures
    factor = 1.0 - math.exp(-dt / cfg.thermal_time_constant_s)
    for component in components:
        if str(component.get("type", "")).upper() != "R":
            continue
        component_id = str(component.get("id", ""))
        branch = (branches or {}).get(component_id, {})
        power = abs(float(branch.get("power_w", 0.0)))
        props = component.get("properties") if isinstance(component.get("properties"), dict) else {}
        theta = _finite_value(
            component.get("thermal_resistance_c_per_w", props.get("thermalResistanceCPerW", cfg.thermal_resistance_c_per_w)),
            cfg.thermal_resistance_c_per_w,
        )
        target = cfg.ambient_temp_c + power * max(0.0, theta)
        old = temperatures.get(component_id, cfg.ambient_temp_c)
        temperatures[component_id] = old + (target - old) * factor
    return temperatures


def estimate_thermal_temperatures(components, branches, config):
    temperatures = {}
    for component in components:
        if str(component.get("type", "")).upper() != "R":
            continue
        component_id = str(component.get("id", ""))
        branch = (branches or {}).get(component_id, {})
        power = abs(float(branch.get("power_w", 0.0)))
        props = component.get("properties") if isinstance(component.get("properties"), dict) else {}
        theta = _finite_value(
            component.get(
                "thermal_resistance_c_per_w",
                props.get("thermalResistanceCPerW", config.thermal_resistance_c_per_w),
            ),
            config.thermal_resistance_c_per_w,
        )
        temperatures[component_id] = config.ambient_temp_c + power * max(0.0, theta)
    return temperatures


def apply_switch_bounce(components, time_s, cfg):
    if not (cfg and cfg.include_real_world and cfg.enable_switch_bounce):
        return components
    adjusted = []
    bounce_times = (0.00035, 0.00085, 0.0018, 0.0033)
    for component in components:
        if not component.get("real_world_switch"):
            adjusted.append(component)
            continue
        item = dict(component)
        duration = float(item.get("switch_bounce_duration_s", 0.005))
        closed = bool(item.get("switch_closed", False))
        if 0 <= time_s < duration:
            count = sum(1 for edge in bounce_times if edge <= time_s)
            if count % 2 == 1:
                item["value"] = 1e12 if closed else 0.01
        adjusted.append(item)
    return adjusted


def apply_temperature_to_resistors(components, temperatures, cfg):
    if not (cfg and cfg.include_real_world and cfg.enable_thermal_drift):
        return components
    adjusted = []
    for component in components:
        item = dict(component)
        if str(item.get("type", "")).upper() == "R":
            temp = temperatures.get(str(item.get("id", "")), cfg.ambient_temp_c)
            delta_temp = temp - cfg.ambient_temp_c
            coefficient = component_tempco_ppm(item) * 1e-6
            nominal = float(item.get("value", 1.0))
            item["value"] = max(1e-12, nominal * (1.0 + coefficient * delta_temp))
        adjusted.append(item)
    return adjusted


def thermal_diagnostics(temperatures, warning_temp_c=125.0):
    diagnostics = []
    for component_id, temperature in sorted((temperatures or {}).items()):
        if float(temperature) >= warning_temp_c:
            diagnostics.append({
                "code": "thermal_warning",
                "severity": "warning",
                "componentId": component_id,
                "temperatureC": round(float(temperature), 2),
                "message": f"Component '{component_id}' reached {float(temperature):.1f} °C.",
            })
    return diagnostics


def apply_component_tolerances(components, config):
    """Apply stable per-component uniform tolerances and report nominal/actual values."""
    if not config.include_real_world:
        return components, {}
    actual_values = {}
    varied = []
    for component in components:
        item = dict(component)
        kind = str(item.get("type", "")).upper()
        props = dict(item.get("properties") or {})
        if kind in ("DIODE_MODEL", "LED_MODEL", "ZENER_MODEL", "ZENER_DIODE"):
            voltage_key = "vz" if kind in ("ZENER_MODEL", "ZENER_DIODE") else "vf"
            source_key = next(
                (
                    key for key in (
                        voltage_key, "zenerVoltage", "v_z",
                        "forwardVoltage", "forward_voltage",
                    )
                    if key in props or key in item
                ),
                voltage_key,
            )
            nominal = _finite_value(item.get(source_key, props.get(source_key, 5.1 if voltage_key == "vz" else 0.7)), 0.7)
            tolerance = _component_tolerance(item, config)
            fraction = _bounded_gaussian_fraction(config.seed, item.get("id", ""), tolerance or 0.0)
            thermal_drift = (
                -0.002 * (config.ambient_temp_c - 25.0)
                if config.enable_thermal_drift
                else 0.0
            )
            actual = max(0.01, nominal * (1.0 + fraction) + thermal_drift)
            props[voltage_key] = actual
            item[voltage_key] = actual
            item["properties"] = props
            actual_values[str(item.get("id", ""))] = {
                "nominal": nominal,
                "actual": actual,
                "tolerance": tolerance or 0.0,
                "thermalDrift": thermal_drift,
            }
            varied.append(item)
            continue
        if kind in ("BJT_NPN_MODEL", "BJT_PNP_MODEL"):
            tolerance = 0.0
            nominal = _finite_value(
                item.get("vbe", props.get("vbe", props.get("vbeOn", 0.7))),
                0.7,
            )
            thermal_drift = (
                -0.002 * (config.ambient_temp_c - 25.0)
                if config.enable_thermal_drift
                else 0.0
            )
            actual = max(0.01, nominal + thermal_drift)
            props["vbe"] = actual
            item["vbe"] = actual
            item["properties"] = props
            actual_values[str(item.get("id", ""))] = {
                "nominal": nominal,
                "actual": actual,
                "tolerance": tolerance,
                "thermalDrift": thermal_drift,
            }
            varied.append(item)
            continue
        tolerance = _component_tolerance(item, config)
        if tolerance is None:
            varied.append(item)
            continue
        if "value" not in item:
            varied.append(item)
            continue
        try:
            nominal = float(item["value"])
        except (TypeError, ValueError):
            varied.append(item)
            continue
        if not math.isfinite(nominal):
            varied.append(item)
            continue
        component_id = str(item.get("id", ""))
        fraction = _bounded_gaussian_fraction(config.seed, component_id, tolerance) if config.enable_tolerance else 0.0
        thermal_fraction = 0.0
        if config.enable_thermal_drift:
            tempco = component_tempco_ppm(item)
            thermal_fraction = tempco * 1e-6 * (config.ambient_temp_c - 25.0)
        actual = nominal * (1.0 + fraction + thermal_fraction)
        if str(item.get("type", "")).upper() in ("R", "C", "L") and nominal > 0:
            actual = max(nominal * 1e-6, actual)
        item["value"] = actual
        actual_values[component_id] = {
            "nominal": nominal,
            "actual": actual,
            "tolerance": tolerance,
            "thermalDrift": thermal_fraction,
        }
        varied.append(item)
    return varied, actual_values


def add_dmm_adc_flicker(result, config, mode, current_range="mA"):
    if not (config.include_real_world and config.enable_noise):
        return result
    value = result.get("value")
    if not isinstance(value, (int, float)) or not math.isfinite(float(value)):
        return result
    mode = str(mode).lower()
    lsd = (
        0.01 if str(current_range).strip().lower() in ("10a", "10 a", "10a_dc", "10a_ac")
        else 1e-6
    ) if mode in ("i_dc", "i_ac") else 1e-3
    digest = hashlib.sha256(f"{config.seed}:dmm:{mode}:{current_range}".encode("utf-8")).digest()
    rng = random.Random(int.from_bytes(digest[:8], "big"))
    noisy_value = float(value) + rng.uniform(-lsd, lsd)
    result["value"] = round(noisy_value, 6 if mode in ("i_dc", "i_ac") else 3)
    result["display"] = fmt_si(result["value"], "A" if mode in ("i_dc", "i_ac") else "V")
    return result


def apply_scope_adc(transient, probes, config):
    if not (
        config.include_real_world
        and config.enable_noise
        and isinstance(transient, dict)
    ):
        return
    channels = transient.get("channels", {})
    for probe in probes or ():
        if not isinstance(probe, dict):
            continue
        channel = channels.get(str(probe.get("id", "")))
        if not isinstance(channel, dict):
            continue
        samples = channel.get("voltages")
        if not isinstance(samples, list) or not samples:
            continue
        values = [float(sample) for sample in samples]
        vdiv = _finite_value(probe.get("volts_per_div"), 0.0)
        full_scale = (
            max(vdiv * 8.0, 1e-6)
            if vdiv > 0
            else max((max(values) - min(values)) * 1.2, 8e-3)
        )
        center = 0.5 * (max(values) + min(values))
        lsb = full_scale / 255.0
        rng = _component_rng(config.seed, f"scope:{probe.get('id', '')}")
        channel["voltages"] = [
            round(
                center + round((sample - center) / lsb) * lsb
                + rng.gauss(0.0, config.noise_std_v),
                12,
            )
            for sample in values
        ]
        measured = channel["voltages"]
        vmax = max(measured)
        vmin = min(measured)
        channel["metrics"] = {
            **channel.get("metrics", {}),
            "vpp": round(vmax - vmin, 6),
            "vrms": round(math.sqrt(sum(value * value for value in measured) / len(measured)), 6),
            "vmax": round(vmax, 6),
            "vmin": round(vmin, 6),
        }


def add_measurement_noise(output, baseline, config, actual_values=None):
    """Summarize physically injected transient noise against the same deterministic circuit."""
    transient = output.get("transient") or {}
    baseline_channels = (baseline or {}).get("channels", {})
    rms_noise = {}
    snr = {}
    channels = transient.get("channels", {})
    for channel_id, channel in channels.items():
        base = baseline_channels.get(channel_id, {})
        measured = channel.get("voltages", [])
        reference = base.get("voltages", [])
        count = min(len(measured), len(reference))
        residual = [float(measured[i]) - float(reference[i]) for i in range(count)]
        rms = math.sqrt(sum(value * value for value in residual) / count) if count else 0.0
        signal_rms = math.sqrt(sum(float(value) ** 2 for value in reference[:count]) / count) if count else 0.0
        rms_noise[channel_id] = round(rms, 12)
        snr[channel_id] = round(20.0 * math.log10(signal_rms / rms), 3) if rms > 0 and signal_rms > 0 else None

    thermal_temps = dict(transient.get("thermalTemperatures", {}))
    for component_id in (actual_values or {}):
        thermal_temps.setdefault(component_id, config.ambient_temp_c)
    output["noiseMetrics"] = {
        "enabled": bool(config.include_real_world and config.enable_noise),
        "rmsNoiseV": rms_noise,
        "snrDb": snr,
        "thermalTempC": {key: round(float(value), 3) for key, value in thermal_temps.items()},
    }


def scope_input_resistance(probe, config=None):
    attenuation = str(probe.get("probe_attenuation", "1x")).strip().lower()
    if config is None:
        return 10e6 if attenuation in ("10x", "10", "10.0") else 1e6
    return config.probe_10x_input_resistance_ohm if attenuation in ("10x", "10", "10.0") else config.probe_input_resistance_ohm


def scope_input_capacitance(probe):
    attenuation = str(probe.get("probe_attenuation", "1x")).strip().lower()
    return 15e-12 if attenuation in ("10x", "10", "10.0") else 100e-12


def _finite_value(value, default):
    try:
        result = float(value)
    except (TypeError, ValueError):
        return default
    return result if math.isfinite(result) else default


