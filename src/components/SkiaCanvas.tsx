import {type FC, useRef, useEffect, useState} from 'react';
import type {CanvasKit, Surface} from 'canvaskit-wasm';
import {initCanvasKit} from '../utils/canvaskit';

type SkiaCanvasProps = {
    width?: number;
    height?: number;
    onInit?: (canvasKit: CanvasKit, surface: Surface, canvas: HTMLCanvasElement) => void;
    onDispose?: () => void;
};

const SkiaCanvas: FC<SkiaCanvasProps> = ({width, height, onInit, onDispose}) => {
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [canvasKit, setCanvasKit] = useState<CanvasKit | null>(null);

    useEffect(() => {
        initCanvasKit().then((ck) => {
            setCanvasKit(ck);
        });
    }, []);

    useEffect(() => {
        if (!canvasKit || !canvasRef.current) return;

        const surface = canvasKit.MakeWebGLCanvasSurface(canvasRef.current);
        if (surface) {
            const canvas = surface.getCanvas();
            canvas.clear(canvasKit.Color(255, 255, 255, 255));

            surface.flush();
            onInit?.(canvasKit, surface, canvasRef.current);

            return () => {
                try {
                    surface.delete();
                } catch (e) {
                    console.log(e);
                }
                onDispose?.();
            };
        }

    }, [canvasKit, onInit, onDispose]);

    return <canvas ref={canvasRef} width={width} height={height}/>;
};

export default SkiaCanvas;