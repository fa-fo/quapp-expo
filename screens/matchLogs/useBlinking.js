import {useTick} from './useTicker';

// true/false im Sekundentakt (startet mit true). Nur aktiv, wenn enabled = true.
export function useBlinking(enabled = true) {
    const tick = useTick(enabled);
    return enabled ? tick % 2 === 0 : true;
}
