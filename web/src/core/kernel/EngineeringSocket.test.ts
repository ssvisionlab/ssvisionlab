import test from 'node:test';
import assert from 'node:assert/strict';
import { webSocketService } from '../api/WebSocketService';
import { EngineeringSocket } from './EngineeringSocket';
import { KernelEvents } from './KernelEvents';

test('EngineeringSocket does not open a project-scoped WebSocket without a project ID', async () => {
  const service = webSocketService as typeof webSocketService & { connect: () => void };
  const originalConnect = service.connect;
  let connectCalls = 0;
  service.connect = () => {
    connectCalls++;
  };

  try {
    await new EngineeringSocket(new KernelEvents()).connect(true);
    assert.equal(connectCalls, 0);
  } finally {
    service.connect = originalConnect;
  }
});
