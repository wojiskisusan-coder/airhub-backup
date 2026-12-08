import { DEBUG } from '../config';

export function handleError(err: Error) {
  if (DEBUG) {
    // eslint-disable-next-line no-console
    console.error('[AirHub]', err);
  }
}
