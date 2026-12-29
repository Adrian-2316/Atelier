import type { DeviceKind, Plan } from '../shared/types.ts'

/** An invented flat, for trying the app before you add your own. */
export const SAMPLE_PLAN: Plan = {
  floors: [{
    id: 'sample', name: 'Ground floor',
    rooms: [
      { id: 'living', name: 'Living room', type: 'living', points: [[0, 0], [5.4, 0], [5.4, 4.6], [0, 4.6]] },
      { id: 'kitchen', name: 'Kitchen', type: 'kitchen', points: [[5.4, 0], [8.8, 0], [8.8, 3.4], [5.4, 3.4]] },
      { id: 'utility', name: 'Utility room', type: 'laundry', points: [[8.8, 0], [10.9, 0], [10.9, 3.4], [8.8, 3.4]] },
      { id: 'hall', name: 'Hall', type: 'hall', points: [[5.4, 3.4], [10.9, 3.4], [10.9, 4.6], [5.4, 4.6]] },
      { id: 'bedroom', name: 'Bedroom', type: 'bedroom', points: [[0, 4.6], [4.2, 4.6], [4.2, 8.4], [0, 8.4]] },
      { id: 'bathroom', name: 'Bathroom', type: 'bathroom', points: [[4.2, 4.6], [6.8, 4.6], [6.8, 8.4], [4.2, 8.4]] },
      { id: 'office', name: 'Office', type: 'office', points: [[6.8, 4.6], [10.9, 4.6], [10.9, 8.4], [6.8, 8.4]] },
      { id: 'terrace', name: 'Terrace', type: 'terrace', points: [[0, 8.4], [4.2, 8.4], [4.2, 10.4], [0, 10.4]] },
    ],
    openings: [
      { id: 'd1', kind: 'door', a: [10.9, 3.55], b: [10.9, 4.45] },
      { id: 'd2', kind: 'door', a: [5.4, 3.55], b: [5.4, 4.45] },
      { id: 'd3', kind: 'door', a: [6.4, 3.4], b: [7.3, 3.4] },
      { id: 'd4', kind: 'door', a: [9.4, 3.4], b: [10.2, 3.4] },
      { id: 'd5', kind: 'door', a: [2.9, 4.6], b: [3.7, 4.6] },
      { id: 'd6', kind: 'door', a: [5.7, 4.6], b: [6.5, 4.6] },
      { id: 'd7', kind: 'door', a: [8, 4.6], b: [8.8, 4.6] },
      { id: 'd8', kind: 'door', a: [1.6, 8.4], b: [2.8, 8.4] },
      { id: 'w1', kind: 'window', a: [1.2, 0], b: [4.2, 0] },
      { id: 'w2', kind: 'window', a: [6.3, 0], b: [7.9, 0] },
      { id: 'w3', kind: 'window', a: [0, 5.6], b: [0, 7.4] },
      { id: 'w4', kind: 'window', a: [5.1, 8.4], b: [5.9, 8.4] },
      { id: 'w5', kind: 'window', a: [7.9, 8.4], b: [9.8, 8.4] },
    ],
  }],
}

export const SAMPLE_DEVICES: { name: string; kind: DeviceKind; roomId: string; position: [number, number]; askFirst?: boolean }[] = [
  { name: 'Ceiling light', kind: 'light', roomId: 'living', position: [2.7, 1.7] },
  { name: 'Reading lamp', kind: 'light', roomId: 'living', position: [0.8, 3.8] },
  { name: 'Thermostat', kind: 'thermostat', roomId: 'living', position: [4.7, 3] },
  { name: 'Blinds', kind: 'cover', roomId: 'living', position: [2.7, 0.4] },
  { name: 'Kitchen light', kind: 'light', roomId: 'kitchen', position: [7.1, 1.4] },
  { name: 'Fridge plug', kind: 'switch', roomId: 'kitchen', position: [8.2, 2.7], askFirst: true },
  { name: 'Boiler', kind: 'boiler', roomId: 'utility', position: [9.85, 1.2] },
  { name: 'Front door', kind: 'lock', roomId: 'hall', position: [10.4, 4] },
  { name: 'Bedroom light', kind: 'light', roomId: 'bedroom', position: [2, 6.3] },
  { name: 'Terrace light', kind: 'light', roomId: 'terrace', position: [2.1, 9.4] },
  { name: 'Humidity', kind: 'sensor', roomId: 'bathroom', position: [5.5, 6.9] },
  { name: 'Office light', kind: 'light', roomId: 'office', position: [8.8, 6.3] },
]
