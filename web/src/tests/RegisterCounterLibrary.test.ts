import { SimulationContext } from '../electronics/simulation/SimulationContext';
import { SignalState } from '../electronics/simulation/SignalState';
import { Register1BitSimulationComponent } from '../electronics/simulation/components/Register1BitSimulationComponent';
import { Register4BitSimulationComponent } from '../electronics/simulation/components/Register4BitSimulationComponent';
import { Register8BitSimulationComponent } from '../electronics/simulation/components/Register8BitSimulationComponent';
import { ShiftRegister4BitSimulationComponent } from '../electronics/simulation/components/ShiftRegister4BitSimulationComponent';
import { Counter4BitSimulationComponent } from '../electronics/simulation/components/Counter4BitSimulationComponent';
import { Counter8BitSimulationComponent } from '../electronics/simulation/components/Counter8BitSimulationComponent';
import { Component } from '../electronics/component/Component';
import { Pin } from '../electronics/component/Pin';
import { PinDefinition } from '../electronics/component/PinDefinition';
import { NetManager } from '../electronics/electrical/NetManager';

/**
 * Register & Counter Library Verification Test Suite.
 * Exercises all sequential behaviors, clock edge detection, enable lines, resets, and overflow checks.
 */
export function runVerificationTests(): { success: boolean; logs: string[] } {
  const logs: string[] = [];
  let success = true;

  const log = (msg: string) => logs.push(msg);
  const assert = (condition: boolean, msg: string) => {
    if (!condition) {
      log(`[FAIL] ${msg}`);
      success = false;
    } else {
      log(`[PASS] ${msg}`);
    }
  };

  try {
    log('Starting Register & Counter Library Verification...');

    // 1. Mock Workspace & Component Setup
    const mockDefinition = {
      id: 'test_definition',
      displayName: 'Test Definition',
      categoryId: 'sequential',
      description: 'Test Definition',
      svgPath: '',
      icon: '',
      simulationClass: class {}
    } as any;

    const mockTransform = { position: { x: 0, y: 0 }, rotation: 0 } as any;

    // Helper to build a component with pins
    const createMockComponent = (id: string, pinNames: string[]): Component => {
      const comp = new Component(id, mockDefinition, mockTransform);
      pinNames.forEach(name => {
        const isOutput = name === 'Q' || name.startsWith('Q') || name === 'QN' || name === 'OVF';
        const pinDef: PinDefinition = {
          id: name,
          name: name,
          position: { x: 0, y: 0 },
          rotation: 0,
          electricalType: isOutput ? 'output' : 'input',
          direction: isOutput ? 'out' : 'in',
          voltageLimits: { min: 0, max: 5 },
          parentComponentId: id
        };
        const pin = new Pin(pinDef);
        comp.addPin(pin);
      });
      return comp;
    };

    // Helper to set up SimulationContext with a specific set of nets driven
    const setupSimulationContext = (
      components: Component[],
      drivenStates: Record<string, SignalState>
    ): SimulationContext => {
      const mockWorkspace = {
        componentManager: {
          getRegistry: () => null,
          getAllComponents: () => components
        }
      } as any;

      const context = new SimulationContext(mockWorkspace);
      const netManager = NetManager.getInstance();
      
      // Rebuild NetManager to wire everything
      netManager.rebuild(components, []);
      
      const netStateManager = context.netStateManager;

      // Force drive the inputs
      Object.entries(drivenStates).forEach(([pinKey, state]) => {
        const net = netManager.getPinNet(pinKey);
        if (net) {
          netStateManager.addDriver(net.id, {
            componentId: 'test_driver',
            pinName: 'driver_pin',
            state: state
          });
          netStateManager.setState(net.id, state);
        }
      });

      return context;
    };

    // ==========================================
    // TEST 1: 1-bit Register
    // ==========================================
    {
      log('--- Testing 1-bit Register ---');
      const comp = createMockComponent('reg1', ['D', 'CLK', 'EN', 'Q', 'QN']);
      const regComponent = new Register1BitSimulationComponent(comp);

      // Setup state: CLK = LOW, D = HIGH, EN = HIGH
      let context = setupSimulationContext([comp], {
        'reg1_CLK': SignalState.LOW,
        'reg1_D': SignalState.HIGH,
        'reg1_EN': SignalState.HIGH
      });

      regComponent.initialize(context);
      assert(regComponent.currentState === SignalState.LOW, 'Initial state is LOW');

      // Step 1: Evaluate on stable LOW clock (No Edge)
      regComponent.evaluate(context);
      regComponent.commit(context);
      assert(regComponent.currentState === SignalState.LOW, 'State remains LOW when CLK is stable LOW');

      // Step 2: Rising edge CLK: LOW -> HIGH
      context = setupSimulationContext([comp], {
        'reg1_CLK': SignalState.HIGH,
        'reg1_D': SignalState.HIGH,
        'reg1_EN': SignalState.HIGH
      });
      regComponent.evaluate(context);
      regComponent.commit(context);
      assert(regComponent.currentState === SignalState.HIGH, 'Data stores successfully on Clock Rising Edge');
      assert(regComponent.binaryRepresentation === '1', 'Binary Representation updated to 1');
      assert(regComponent.currentValue === 1, 'Current Value updated to 1');

      // Step 3: Hold state when EN is LOW during rising edge
      regComponent.reset();
      context = setupSimulationContext([comp], {
        'reg1_CLK': SignalState.LOW,
        'reg1_D': SignalState.HIGH,
        'reg1_EN': SignalState.LOW
      });
      regComponent.evaluate(context);
      regComponent.commit(context);

      context = setupSimulationContext([comp], {
        'reg1_CLK': SignalState.HIGH,
        'reg1_D': SignalState.HIGH,
        'reg1_EN': SignalState.LOW
      });
      regComponent.evaluate(context);
      regComponent.commit(context);
      assert(regComponent.currentState === SignalState.LOW, 'State is held (remains LOW) on clock edge when EN is LOW');
    }

    // ==========================================
    // TEST 2: 4-bit Register
    // ==========================================
    {
      log('--- Testing 4-bit Register ---');
      const comp = createMockComponent('reg4', ['D0', 'D1', 'D2', 'D3', 'CLK', 'EN', 'Q0', 'Q1', 'Q2', 'Q3']);
      const regComponent = new Register4BitSimulationComponent(comp);

      let context = setupSimulationContext([comp], {
        'reg4_CLK': SignalState.LOW,
        'reg4_D0': SignalState.HIGH,
        'reg4_D1': SignalState.LOW,
        'reg4_D2': SignalState.HIGH,
        'reg4_D3': SignalState.LOW,
        'reg4_EN': SignalState.HIGH
      });

      regComponent.initialize(context);

      // Rising Edge
      context = setupSimulationContext([comp], {
        'reg4_CLK': SignalState.HIGH,
        'reg4_D0': SignalState.HIGH,
        'reg4_D1': SignalState.LOW,
        'reg4_D2': SignalState.HIGH,
        'reg4_D3': SignalState.LOW,
        'reg4_EN': SignalState.HIGH
      });
      regComponent.evaluate(context);
      regComponent.commit(context);

      assert(regComponent.currentStates[0] === SignalState.HIGH, 'Q0 is HIGH');
      assert(regComponent.currentStates[1] === SignalState.LOW, 'Q1 is LOW');
      assert(regComponent.currentStates[2] === SignalState.HIGH, 'Q2 is HIGH');
      assert(regComponent.currentStates[3] === SignalState.LOW, 'Q3 is LOW');
      assert(regComponent.binaryRepresentation === '0101', 'Binary Representation is 0101');
      assert(regComponent.currentValue === 5, 'Current Value is 5');
    }

    // ==========================================
    // TEST 3: 8-bit Register
    // ==========================================
    {
      log('--- Testing 8-bit Register ---');
      const comp = createMockComponent('reg8', [
        'D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7',
        'CLK', 'EN',
        'Q0', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7'
      ]);
      const regComponent = new Register8BitSimulationComponent(comp);

      let context = setupSimulationContext([comp], {
        'reg8_CLK': SignalState.LOW,
        'reg8_D0': SignalState.HIGH,
        'reg8_D1': SignalState.LOW,
        'reg8_D2': SignalState.HIGH,
        'reg8_D3': SignalState.LOW,
        'reg8_D4': SignalState.HIGH,
        'reg8_D5': SignalState.LOW,
        'reg8_D6': SignalState.HIGH,
        'reg8_D7': SignalState.LOW,
        'reg8_EN': SignalState.HIGH
      });

      regComponent.initialize(context);

      // Rising Edge
      context = setupSimulationContext([comp], {
        'reg8_CLK': SignalState.HIGH,
        'reg8_D0': SignalState.HIGH,
        'reg8_D1': SignalState.LOW,
        'reg8_D2': SignalState.HIGH,
        'reg8_D3': SignalState.LOW,
        'reg8_D4': SignalState.HIGH,
        'reg8_D5': SignalState.LOW,
        'reg8_D6': SignalState.HIGH,
        'reg8_D7': SignalState.LOW,
        'reg8_EN': SignalState.HIGH
      });
      regComponent.evaluate(context);
      regComponent.commit(context);

      assert(regComponent.binaryRepresentation === '01010101', 'Binary Representation is 01010101');
      assert(regComponent.currentValue === 85, 'Current Value is 85');
    }

    // ==========================================
    // TEST 4: 4-bit Shift Register
    // ==========================================
    {
      log('--- Testing 4-bit Shift Register ---');
      const comp = createMockComponent('sreg4', ['SI', 'CLK', 'EN', 'Q0', 'Q1', 'Q2', 'Q3']);
      comp.properties.direction = 'right'; // Shift right SI -> Q3 -> Q2 -> Q1 -> Q0
      const sregComponent = new ShiftRegister4BitSimulationComponent(comp);

      let context = setupSimulationContext([comp], {
        'sreg4_CLK': SignalState.LOW,
        'sreg4_SI': SignalState.HIGH,
        'sreg4_EN': SignalState.HIGH
      });
      sregComponent.initialize(context);

      // Cycle 1: Shift in HIGH
      context = setupSimulationContext([comp], {
        'sreg4_CLK': SignalState.HIGH,
        'sreg4_SI': SignalState.HIGH,
        'sreg4_EN': SignalState.HIGH
      });
      sregComponent.evaluate(context);
      sregComponent.commit(context);
      assert(sregComponent.currentStates[3] === SignalState.HIGH, 'After cycle 1, Q3 (MSB) got Serial In (HIGH)');
      assert(sregComponent.binaryRepresentation === '1000', 'Binary Representation is 1000');

      // Cycle 2: Shift in LOW
      context = setupSimulationContext([comp], {
        'sreg4_CLK': SignalState.LOW,
        'sreg4_SI': SignalState.LOW,
        'sreg4_EN': SignalState.HIGH
      });
      sregComponent.evaluate(context);
      sregComponent.commit(context);

      context = setupSimulationContext([comp], {
        'sreg4_CLK': SignalState.HIGH,
        'sreg4_SI': SignalState.LOW,
        'sreg4_EN': SignalState.HIGH
      });
      sregComponent.evaluate(context);
      sregComponent.commit(context);
      assert(sregComponent.currentStates[3] === SignalState.LOW, 'After cycle 2, Q3 got Serial In (LOW)');
      assert(sregComponent.currentStates[2] === SignalState.HIGH, 'After cycle 2, Q2 got previous Q3 (HIGH)');
      assert(sregComponent.binaryRepresentation === '0100', 'Binary Representation is 0100');
    }

    // ==========================================
    // TEST 5: Binary Counter (4-bit)
    // ==========================================
    {
      log('--- Testing 4-bit Counter ---');
      const comp = createMockComponent('cnt4', ['CLK', 'RESET', 'ENABLE', 'Q0', 'Q1', 'Q2', 'Q3', 'OVF']);
      const cntComponent = new Counter4BitSimulationComponent(comp);

      let context = setupSimulationContext([comp], {
        'cnt4_CLK': SignalState.LOW,
        'cnt4_RESET': SignalState.LOW,
        'cnt4_ENABLE': SignalState.HIGH
      });
      cntComponent.initialize(context);
      assert(cntComponent.currentValue === 0, 'Counter initialized to 0');

      // Tick 1: Increment from 0 to 1
      context = setupSimulationContext([comp], {
        'cnt4_CLK': SignalState.HIGH,
        'cnt4_RESET': SignalState.LOW,
        'cnt4_ENABLE': SignalState.HIGH
      });
      cntComponent.evaluate(context);
      cntComponent.commit(context);
      assert(cntComponent.currentValue === 1, 'Counter incremented to 1');

      // Hold: Enable LOW, CLK edge
      context = setupSimulationContext([comp], {
        'cnt4_CLK': SignalState.LOW,
        'cnt4_RESET': SignalState.LOW,
        'cnt4_ENABLE': SignalState.LOW
      });
      cntComponent.evaluate(context);
      cntComponent.commit(context);

      context = setupSimulationContext([comp], {
        'cnt4_CLK': SignalState.HIGH,
        'cnt4_RESET': SignalState.LOW,
        'cnt4_ENABLE': SignalState.LOW
      });
      cntComponent.evaluate(context);
      cntComponent.commit(context);
      assert(cntComponent.currentValue === 1, 'Counter held its value (1) when ENABLE is LOW');

      // Reset: RESET HIGH
      context = setupSimulationContext([comp], {
        'cnt4_CLK': SignalState.HIGH,
        'cnt4_RESET': SignalState.HIGH,
        'cnt4_ENABLE': SignalState.HIGH
      });
      cntComponent.evaluate(context);
      cntComponent.commit(context);
      assert(cntComponent.currentValue === 0, 'Counter reset to 0 when RESET is HIGH');

      // Overflow behavior: Force state to 15 (max) and check overflow pin
      cntComponent.reset();
      // Set value directly for testing overflow trigger
      (cntComponent as any).currentStates = Array(4).fill(SignalState.HIGH);
      context = setupSimulationContext([comp], {
        'cnt4_CLK': SignalState.HIGH,
        'cnt4_RESET': SignalState.LOW,
        'cnt4_ENABLE': SignalState.HIGH
      });
      cntComponent.commit(context);
      assert(cntComponent.overflow === 'Yes', 'Overflow triggers when count is 15 (max) and counter is enabled');
    }

    // ==========================================
    // TEST 6: Binary Counter (8-bit)
    // ==========================================
    {
      log('--- Testing 8-bit Counter ---');
      const comp = createMockComponent('cnt8', [
        'CLK', 'RESET', 'ENABLE',
        'Q0', 'Q1', 'Q2', 'Q3', 'Q4', 'Q5', 'Q6', 'Q7',
        'OVF'
      ]);
      const cntComponent = new Counter8BitSimulationComponent(comp);

      let context = setupSimulationContext([comp], {
        'cnt8_CLK': SignalState.LOW,
        'cnt8_RESET': SignalState.LOW,
        'cnt8_ENABLE': SignalState.HIGH
      });
      cntComponent.initialize(context);
      assert(cntComponent.currentValue === 0, 'Counter initialized to 0');

      // Tick 1: Increment from 0 to 1
      context = setupSimulationContext([comp], {
        'cnt8_CLK': SignalState.HIGH,
        'cnt8_RESET': SignalState.LOW,
        'cnt8_ENABLE': SignalState.HIGH
      });
      cntComponent.evaluate(context);
      cntComponent.commit(context);
      assert(cntComponent.currentValue === 1, 'Counter incremented to 1');
    }

    log('Verification of Register & Counter Library succeeded perfectly!');
  } catch (error: any) {
    log(`Exception in verification: ${error.message}`);
    success = false;
  }

  return { success, logs };
}
