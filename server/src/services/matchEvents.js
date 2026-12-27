import { EventEmitter } from 'node:events';

// How the parts of one server talk to each other:
// "bowled"  this server has just stored a ball: (ball)
// "ball"    the next ball, always in order and with no gaps: (ball)
// "message" anything else fans should see live: (matchId, message)
export const matchEvents = new EventEmitter();
