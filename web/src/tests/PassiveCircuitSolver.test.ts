import { ElectricalConnectivityEngine } from '../electronics/electrical/ElectricalConnectivityEngine';

// Standalone solver function mirroring Simulator.tsx logic using ElectricalConnectivityEngine
function solvePassiveCircuit(components: any[], wires: any[]): Set<string> {
  const connectivityEngine = ElectricalConnectivityEngine.getInstance();
  
  // Rebuild the Electrical Connectivity Engine to get the correct nets
  connectivityEngine.netBuilder.rebuild(components, wires);

  const adj = new Map<string, string[]>();

  const addEdge = (u: string, v: string) => {
    u = u.toUpperCase();
    v = v.toUpperCase();
    if (!adj.has(u)) adj.set(u, []);
    if (!adj.has(v)) adj.set(v, []);
    adj.get(u)!.push(v);
  };

  const getNetIdOfPin = (compId: string, pinName: string): string | null => {
    const pinKey = `${compId}_${pinName.toUpperCase()}`;
    const net = connectivityEngine.netBuilder.getPinNet(pinKey);
    return net ? net.id : null;
  };

  components.forEach(comp => {
    if (comp.definitionId === 'resistor') {
      const net1 = getNetIdOfPin(comp.id, 'p1');
      const net2 = getNetIdOfPin(comp.id, 'p2');
      if (net1 && net2) {
        addEdge(net1, net2);
        addEdge(net2, net1);
      }
    } else if (comp.definitionId === 'switch') {
      if (comp.properties.closed) {
        const net1 = getNetIdOfPin(comp.id, 'p1');
        const net2 = getNetIdOfPin(comp.id, 'p2');
        if (net1 && net2) {
          addEdge(net1, net2);
          addEdge(net2, net1);
        }
      }
    } else if (comp.definitionId === 'led') {
      const netAnode = getNetIdOfPin(comp.id, 'anode');
      const netCathode = getNetIdOfPin(comp.id, 'cathode');
      if (netAnode && netCathode) {
        if (!adj.has(netAnode.toUpperCase())) {
          adj.set(netAnode.toUpperCase(), []);
        }
        adj.get(netAnode.toUpperCase())!.push(netCathode.toUpperCase());
      }
    }
  });

  const batteries = components.filter(c => c.definitionId === 'battery');
  const onLeds = new Set<string>();

  batteries.forEach(bat => {
    const netPos = getNetIdOfPin(bat.id, 'positive');
    const netNeg = getNetIdOfPin(bat.id, 'negative');

    if (!netPos || !netNeg) return;

    const posStart = netPos.toUpperCase();
    const negTarget = netNeg.toUpperCase();

    // BFS 1: Find all nets reachable from Battery +
    const reachableFromPos = new Set<string>();
    const queuePos: string[] = [posStart];
    reachableFromPos.add(posStart);

    while (queuePos.length > 0) {
      const curr = queuePos.shift()!;
      const neighbors = adj.get(curr) || [];
      neighbors.forEach(n => {
        if (!reachableFromPos.has(n)) {
          reachableFromPos.add(n);
          queuePos.push(n);
        }
      });
    }

    // BFS 2: Backwards BFS from Battery -
    const revAdj = new Map<string, string[]>();
    for (const [u, neighbors] of adj.entries()) {
      neighbors.forEach(v => {
        if (!revAdj.has(v)) revAdj.set(v, []);
        revAdj.get(v)!.push(u);
      });
    }

    const reachableToNeg = new Set<string>();
    const queueNeg: string[] = [negTarget];
    reachableToNeg.add(negTarget);

    while (queueNeg.length > 0) {
      const curr = queueNeg.shift()!;
      const neighbors = revAdj.get(curr) || [];
      neighbors.forEach(n => {
        if (!reachableToNeg.has(n)) {
          reachableToNeg.add(n);
          queueNeg.push(n);
        }
      });
    }

    components.forEach(comp => {
      if (comp.definitionId === 'led') {
        const netAnode = getNetIdOfPin(comp.id, 'anode');
        const netCathode = getNetIdOfPin(comp.id, 'cathode');
        if (netAnode && netCathode) {
          const anodeNetUpper = netAnode.toUpperCase();
          const cathodeNetUpper = netCathode.toUpperCase();
          if (reachableFromPos.has(anodeNetUpper) && reachableToNeg.has(cathodeNetUpper)) {
            onLeds.add(comp.id);
          }
        }
      }
    });
  });

  return onLeds;
}

// Assert helper
function assertEquals(actual: any, expected: any, message: string) {
  if (actual !== expected) {
    throw new Error(`FAIL: ${message}. Expected ${expected}, but got ${actual}`);
  }
  console.log(`PASS: ${message}`);
}

export function runTests() {
  console.log('Running Passive Circuit Simulation Solver Tests...');

  // Setup mock components with pins conforming to registration specs
  const battery = { 
    id: 'bat1', 
    definitionId: 'battery', 
    properties: {},
    pins: [
      { name: 'positive', type: 'power' },
      { name: 'negative', type: 'ground' }
    ]
  };
  const toggleSwitch = { 
    id: 'sw1', 
    definitionId: 'switch', 
    properties: { closed: true },
    pins: [
      { name: 'p1', type: 'passive' },
      { name: 'p2', type: 'passive' }
    ]
  };
  const resistor = { 
    id: 'res1', 
    definitionId: 'resistor', 
    properties: {},
    pins: [
      { name: 'p1', type: 'passive' },
      { name: 'p2', type: 'passive' }
    ]
  };
  const led = { 
    id: 'led1', 
    definitionId: 'led', 
    properties: {},
    pins: [
      { name: 'anode', type: 'input' },
      { name: 'cathode', type: 'output' }
    ]
  };

  const components = [battery, toggleSwitch, resistor, led];

  // SCENARIO 1: Complete circuit loop with Switch CLOSED
  let wires: any[] = [
    { from: 'bat1', fromPin: 'positive', to: 'sw1', toPin: 'p1' },
    { from: 'sw1', fromPin: 'p2', to: 'res1', toPin: 'p1' },
    { from: 'res1', fromPin: 'p2', to: 'led1', toPin: 'anode' },
    { from: 'led1', fromPin: 'cathode', to: 'bat1', toPin: 'negative' }
  ];

  let onLeds = solvePassiveCircuit(components, wires);
  assertEquals(onLeds.has('led1'), true, 'LED should be ON in a complete closed circuit with Switch closed');

  // SCENARIO 2: Complete circuit loop with Switch OPEN
  toggleSwitch.properties.closed = false;
  onLeds = solvePassiveCircuit(components, wires);
  assertEquals(onLeds.has('led1'), false, 'LED should be OFF when Switch is open');

  // SCENARIO 3: Polar reversal direction
  toggleSwitch.properties.closed = true;
  wires = [
    { from: 'bat1', fromPin: 'positive', to: 'sw1', toPin: 'p1' },
    { from: 'sw1', fromPin: 'p2', to: 'res1', toPin: 'p1' },
    { from: 'res1', fromPin: 'p2', to: 'led1', toPin: 'cathode' },
    { from: 'led1', fromPin: 'anode', to: 'bat1', toPin: 'negative' }
  ];
  onLeds = solvePassiveCircuit(components, wires);
  assertEquals(onLeds.has('led1'), false, 'LED should be OFF when reverse-biased (polar reversal)');

  // SCENARIO 4: Removing/disconnecting a wire
  wires = [
    { from: 'bat1', fromPin: 'positive', to: 'sw1', toPin: 'p1' },
    { from: 'sw1', fromPin: 'p2', to: 'res1', toPin: 'p1' },
    { from: 'res1', fromPin: 'p2', to: 'led1', toPin: 'anode' }
  ];
  onLeds = solvePassiveCircuit(components, wires);
  assertEquals(onLeds.has('led1'), false, 'LED should be OFF when a wire is disconnected');

  console.log('All tests completed successfully!');
}

runTests();
