import { randomBytes } from 'node:crypto';

/**
 * A secret only this server process knows. Tables can only be created by the server
 * (when the lobby host starts a game), never by a browser asking Colyseus directly:
 * the table refuses to open without this key.
 */
export const TABLE_SERVER_KEY = randomBytes(16).toString('hex');
