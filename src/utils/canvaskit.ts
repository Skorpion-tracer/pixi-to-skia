import CanvasKitInit from 'canvaskit-wasm';
import type {CanvasKit} from 'canvaskit-wasm';
import wasmUrl from 'canvaskit-wasm/bin/canvaskit.wasm?url';

let canvasKitInstance: CanvasKit | null = null;

export const initCanvasKit = async () => {
    if (canvasKitInstance) {
        return canvasKitInstance;
    }

    canvasKitInstance = await CanvasKitInit({
        locateFile: () => wasmUrl,
    });

    return canvasKitInstance;
};