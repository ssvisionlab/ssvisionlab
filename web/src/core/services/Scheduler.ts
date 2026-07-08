import type { Component, SimEvent, SignalState } from '../../types';
import type { NetlistGraph } from '../../electronics/electrical/NetlistGraph';

export class Scheduler {
  private eventQueue: SimEvent[] = [];
  private currentTime: number = 0; // nanoseconds
  private netlist: NetlistGraph;
  private components: Component[] = [];
  private prevPinStates: Map<string, SignalState> = new Map();

  constructor(netlist: NetlistGraph) {
    this.netlist = netlist;
  }

  public setComponents(components: Component[]) {
    this.components = components;
    this.prevPinStates.clear();
  }

  public getCurrentTime(): number {
    return this.currentTime;
  }

  public reset() {
    this.eventQueue = [];
    this.currentTime = 0;
    this.prevPinStates.clear();
  }

  public queueEvent(event: SimEvent) {
    let insertIdx = this.eventQueue.length;
    for (let i = 0; i < this.eventQueue.length; i++) {
      if (this.eventQueue[i].timestamp > event.timestamp) {
        insertIdx = i;
        break;
      }
    }
    this.eventQueue.splice(insertIdx, 0, event);
  }

  public step(durationNs: number) {
    const targetTime = this.currentTime + durationNs;

    while (this.eventQueue.length > 0 && this.eventQueue[0].timestamp <= targetTime) {
      const event = this.eventQueue.shift()!;
      this.currentTime = event.timestamp;

      const pinKey = `${event.targetCompId}_${event.targetPinName}`;
      const prevVal = this.netlist.getPinValue(event.targetCompId, event.targetPinName);

      if (prevVal !== event.value) {
        this.prevPinStates.set(pinKey, prevVal);
        this.netlist.setPinValue(event.targetCompId, event.targetPinName, event.value);
        this.evaluateAffectedComponents(event.targetCompId, event.targetPinName, event.value);
      }
    }

    this.currentTime = targetTime;

    // Handle clocks
    this.components.forEach(c => {
      if (c.type === 'clock') {
        const period = c.state?.period || 1000;
        const halfPeriod = period / 2;
        const lastTickTime = c.state?.lastTickTime || 0;

        if (this.currentTime - lastTickTime >= halfPeriod) {
          const currentVal = this.netlist.getPinValue(c.id, 'CLK');
          const nextVal: SignalState = currentVal === 1 ? 0 : 1;

          c.state = {
            ...c.state,
            lastTickTime: this.currentTime
          };

          this.queueEvent({
            timestamp: this.currentTime,
            targetCompId: c.id,
            targetPinName: 'CLK',
            value: nextVal
          });
        }
      }
    });
  }

  private evaluateAffectedComponents(srcCompId: string, srcPinName: string, newValue: SignalState) {
    const connections = this.netlist.getConnectedPins(srcCompId, srcPinName);

    connections.forEach(connKey => {
      const parts = connKey.split('_');
      const targetCompId = parts[0];
      const targetPinName = parts[1];

      if (targetCompId === srcCompId && targetPinName === srcPinName) return;

      const comp = this.components.find(c => c.id === targetCompId);
      if (!comp) return;

      this.evaluateComponent(comp, targetPinName, newValue);
    });
  }

  private evaluateComponent(comp: Component, changedPinName: string, newValue: SignalState) {
    const getVal = (pinName: string): SignalState => {
      return this.netlist.getPinValue(comp.id, pinName);
    };

    const T = this.currentTime;

    switch (comp.type) {
      case 'and': {
        const in1 = getVal('IN1') === 1;
        const in2 = getVal('IN2') === 1;
        const nextOut: SignalState = (in1 && in2) ? 1 : 0;
        this.queueEvent({
          timestamp: T + 5,
          targetCompId: comp.id,
          targetPinName: 'OUT',
          value: nextOut
        });
        break;
      }
      case 'or': {
        const in1 = getVal('IN1') === 1;
        const in2 = getVal('IN2') === 1;
        const nextOut: SignalState = (in1 || in2) ? 1 : 0;
        this.queueEvent({
          timestamp: T + 5,
          targetCompId: comp.id,
          targetPinName: 'OUT',
          value: nextOut
        });
        break;
      }
      case 'xor': {
        const in1 = getVal('IN1') === 1;
        const in2 = getVal('IN2') === 1;
        const nextOut: SignalState = (in1 !== in2) ? 1 : 0;
        this.queueEvent({
          timestamp: T + 5,
          targetCompId: comp.id,
          targetPinName: 'OUT',
          value: nextOut
        });
        break;
      }
      case 'not': {
        const in1 = getVal('IN') === 1;
        const nextOut: SignalState = in1 ? 0 : 1;
        this.queueEvent({
          timestamp: T + 3,
          targetCompId: comp.id,
          targetPinName: 'OUT',
          value: nextOut
        });
        break;
      }
      case 'dff': {
        if (changedPinName === 'CLK' && newValue === 1) {
          const dVal = getVal('D');
          this.queueEvent({
            timestamp: T + 6,
            targetCompId: comp.id,
            targetPinName: 'Q',
            value: dVal
          });
          this.queueEvent({
            timestamp: T + 6,
            targetCompId: comp.id,
            targetPinName: 'QN',
            value: dVal === 1 ? 0 : 1
          });
        }
        break;
      }
    }
  }
}
