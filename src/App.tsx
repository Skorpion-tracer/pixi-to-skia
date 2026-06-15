import * as PIXI from "pixi.js-legacy";
import { useEffect, useRef } from 'react';
import { cn } from "@bem-react/classname";
import type { CanvasKit, Surface } from 'canvaskit-wasm';
import SkiaCanvas from "./components/SkiaCanvas.tsx";
import { SkiaPixiWrapper } from './utils/skia-pixi-wrapper';
import { PdfExporter } from "./utils/pdf-exporter.ts";
import atom from './assets/atom.png';
import './App.css';

const mainAppClass = cn("main-app");
const columnButtonsClass = cn("column-buttons");
const columnCanvasClass = cn("column-canvas");

const CANVAS_WIDTH = 600;
const CANVAS_HEIGHT = 600;

const SHAPE_MIN_SIZE = 20;
const SHAPE_MAX_SIZE_RATIO = 0.7;
const CIRCLE_MIN_RADIUS = 30;
const CIRCLE_MAX_RADIUS_RATIO = 0.2;
const SPRITE_MIN_SCALE = 0.5;
const SPRITE_MAX_SCALE = 2;

function App() {
    const pixiContainerRef = useRef<PIXI.Container | null>(null);
    const skiaWrapperRef = useRef<SkiaPixiWrapper | null>(null);
    const pixiCanvasRef = useRef<HTMLDivElement | null>(null);
    const pixiAppRef = useRef<PIXI.Application | null>(null);
    const textureRef = useRef<PIXI.Texture | null>(null);

    const pdfExporter = useRef<PdfExporter | null>(null);

    const drawRandomShape = () => {
        const shapeType = getRandomInt(1, 5);
        switch (shapeType) {
            case 1:
                drawRect();
                break;
            case 2:
                drawCircle();
                break;
            case 3:
                drawLine();
                break;
            case 4:
                drawSprite();
                break;
        }
    };

    const drawRect = () => {
        const g = new PIXI.Graphics();
        const randomColor = getRandomColor();
        g.beginFill(randomColor, 1);
        g.lineStyle(1, 0x000000, 1);
        g.drawRect(getRandomInt(0, CANVAS_WIDTH), getRandomInt(0, CANVAS_HEIGHT), getRandomInt(SHAPE_MIN_SIZE, CANVAS_WIDTH * SHAPE_MAX_SIZE_RATIO), getRandomInt(SHAPE_MIN_SIZE, CANVAS_HEIGHT * SHAPE_MAX_SIZE_RATIO));
        g.endFill();
        g.interactive = true;
        g.on('pointerdown', () => {
            console.log('pointerdown Rect!');
        });
        g.on('pointerup', () => {
            console.log('pointerup Rect!');
        });
        pixiContainerRef?.current?.addChild(g);

        if (pixiContainerRef.current) {
            skiaWrapperRef?.current?.render(pixiContainerRef.current);
        }
    };

    const drawCircle = () => {
        const g = new PIXI.Graphics();
        const randomColor = getRandomColor();
        g.beginFill(randomColor, 1);
        g.drawCircle(getRandomInt(0, CANVAS_WIDTH), getRandomInt(0, CANVAS_HEIGHT), getRandomInt(CIRCLE_MIN_RADIUS, CANVAS_WIDTH * CIRCLE_MAX_RADIUS_RATIO));
        g.endFill();
        g.interactive = true;
        g.on('pointerdown', () => {
            console.log('pointerdown Circle!');
        });
        g.on('pointerup', () => {
            console.log('pointerup Circle!');
        });
        pixiContainerRef?.current?.addChild(g);

        if (pixiContainerRef.current) {
            skiaWrapperRef?.current?.render(pixiContainerRef.current);
        }
    };

    const drawLine = () => {
        const g = new PIXI.Graphics();
        const randomColor = getRandomColor();
        g.beginFill(randomColor, 1);
        g.lineStyle(10, randomColor, 1);
        g.moveTo(getRandomInt(0, CANVAS_WIDTH), getRandomInt(0, CANVAS_HEIGHT));
        g.lineTo(getRandomInt(0, CANVAS_WIDTH), getRandomInt(0, CANVAS_HEIGHT));
        g.endFill();
        g.interactive = true;
        g.on('pointerdown', () => {
            console.log('pointerdown Line!');
        });
        g.on('pointerup', () => {
            console.log('pointerup Line!');
        });
        pixiContainerRef?.current?.addChild(g);

        if (pixiContainerRef.current) {
            skiaWrapperRef?.current?.render(pixiContainerRef.current);
        }
    };

    const drawSprite = () => {
        if (textureRef.current) {
            const sprite = new PIXI.Sprite(textureRef.current);
            sprite.position.set(getRandomInt(0, CANVAS_WIDTH), getRandomInt(0, CANVAS_HEIGHT));
            const scale = getRandomInt(SPRITE_MIN_SCALE, SPRITE_MAX_SCALE);
            sprite.scale.set(scale, scale);
            pixiContainerRef?.current?.addChild(sprite);
        } else {
            console.error('Failed to load texture');
        }

        if (pixiContainerRef.current) {
            skiaWrapperRef?.current?.render(pixiContainerRef.current);
        }
    };

    function getRandomInt(min: number, max: number): number {
        return Math.floor(Math.random() * (max - min)) + min;
    }

    function getRandomColor(): number {
        return Math.floor(Math.random() * 0xFFFFFF);
    }

    async function exportToPDF() {
        if (!pixiContainerRef.current) return;

        const pdfData = await pdfExporter.current?.exportToPDF(CANVAS_WIDTH, CANVAS_HEIGHT, pixiContainerRef.current);
        if (!pdfData) return;
        const blob = new Blob([pdfData as BlobPart], {type: 'application/pdf'});
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'scene.pdf';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    useEffect(() => {
        pixiContainerRef.current = new PIXI.Container();
        pdfExporter.current = new PdfExporter();

        return () => {
            pixiContainerRef.current?.destroy({children: true});
            pixiContainerRef.current = null;
        };
    }, []);

    useEffect(() => {
        // 1. Ссылка на ДОМ-элемент (НУЖЕН ОТДЕЛЬНЫЙ REF ДЛЯ DOM)
        const domContainer = pixiCanvasRef.current; // ⚠️ Это должен быть отдельный ref!
        if (!domContainer) {
            console.log("domContainer не найден");
            return;
        }

        console.log("Создаем приложение, размер:", CANVAS_WIDTH, CANVAS_HEIGHT);

        // 2. Создаем приложение. PixiJS САМ создаст canvas.
        const app = new PIXI.Application({
            width: CANVAS_WIDTH,
            height: CANVAS_HEIGHT,
            backgroundAlpha: 0,
            forceCanvas: true,
        });

        pixiAppRef.current = app;

        const init = async () => {
            textureRef.current = await PIXI.Assets.load(atom);
        };
        init();

        // 3. Добавляем canvas от PixiJS в DOM контейнер
        const canvasElement = app.view as HTMLCanvasElement;
        domContainer.appendChild(canvasElement);
        console.log("Canvas добавлен в DOM");

        // 4. Добавляем PixiJS контейнер с графикой в stage
        if (pixiContainerRef.current) {
            app.stage.addChild(pixiContainerRef.current);
            console.log("Контейнер добавлен в stage");
        }

        // 5. Функция очистки
        return () => {
            if (pixiAppRef.current) {
                // Удаляем canvas из DOM
                if (domContainer && pixiAppRef.current.view) {
                    try {
                        domContainer.removeChild(pixiAppRef.current.view as HTMLCanvasElement);
                    } catch (e) {
                        console.log("Ошибка при удалении canvas:", e);
                    }
                }
                // Уничтожаем приложение PixiJS
                pixiAppRef.current.destroy(true, {children: true});
                pixiAppRef.current = null;
                console.log("PixiJS приложение уничтожено");
            }
        };
    }, []);


    const handleSkiaInit = (canvasKit: CanvasKit, surface: Surface, canvas: HTMLCanvasElement) => {
        skiaWrapperRef.current = new SkiaPixiWrapper(canvasKit, surface);
        skiaWrapperRef.current.setHtmlCanvasElement(canvas);

        skiaWrapperRef.current.on('pointerdown', (eventData) => {
            console.log('Graphics clicked:', eventData.target);
        });

        skiaWrapperRef.current.on('pointerup', (eventData) => {
            console.log('Pointer up on:', eventData.target);
        });
        console.log('Skia init in App', canvasKit, surface);
        console.log(pixiContainerRef.current);
        if (pixiContainerRef.current) {
            skiaWrapperRef.current.render(pixiContainerRef.current);
        }
    };

    return (
        <div className={mainAppClass()}>
            <div className={columnButtonsClass()}>
                <button onClick={drawRandomShape}>
                    Сгенерировать случайную линию/фигуру
                </button>
                <button onClick={exportToPDF}>
                    Экспорт в PDF
                </button>
            </div>
            <div className={columnCanvasClass()}>
                <div ref={pixiCanvasRef} style={{width: CANVAS_WIDTH, height: CANVAS_HEIGHT, border: '1px solid black'}}/>
                <SkiaCanvas width={CANVAS_WIDTH} height={CANVAS_HEIGHT} onInit={handleSkiaInit}/>
            </div>
        </div>
    );
}

export default App;
