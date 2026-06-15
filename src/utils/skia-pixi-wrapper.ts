import * as PIXI from 'pixi.js';
import type {Canvas, CanvasKit, Surface} from 'canvaskit-wasm';
import type {GraphicsGeometry} from "pixi.js-legacy";

export interface ISkiaPixiWrapper {
    render(container: PIXI.Container): void;
    setSurface(surface: Surface): void;
    setCanvasKit(canvasKit: CanvasKit): void;
    dispose(): void;
}

export class SkiaPixiWrapper implements ISkiaPixiWrapper {
    private canvasKit: CanvasKit;
    private surface: Surface | null = null;
    private htmlCanvasElement: HTMLCanvasElement | null = null;
    private eventListeners: Map<string, Array<(data: any) => void>> = new Map();
    private graphicsObjects: Map<PIXI.Graphics, {
        path: any;
        worldTransform: PIXI.Matrix;
        bounds: { minX: number, minY: number, maxX: number, maxY: number };
        isRect: boolean;
        rect?: { x: number, y: number, width: number, height: number };
        isCircle?: boolean;
        circle?: { x: number, y: number, radius: number };
    }> = new Map();

    private boundHandleMouseDown = this.handlePointerDown.bind(this);
    private boundHandleMouseUp = this.handlePointerUp.bind(this);

    constructor(canvasKit: CanvasKit, surface?: Surface) {
        this.canvasKit = canvasKit;
        if (surface) this.surface = surface;
    }

    setSurface(surface: Surface): void {
        this.surface = surface;
    }

    setCanvasKit(canvasKit: CanvasKit): void {
        this.canvasKit = canvasKit;
    }

    dispose(): void {
        this.surface = null;
        this.eventListeners.clear();
        this.graphicsObjects.clear();
        this.removeEventHandlers();
    }

    setHtmlCanvasElement(canvasElement: HTMLCanvasElement): void {
        this.removeEventHandlers();
        this.htmlCanvasElement = canvasElement;
        this.setupEventHandlers();
    }

    on(event: string, callback: (data: any) => void): void {
        if (!this.eventListeners.has(event)) {
            this.eventListeners.set(event, []);
        }
        this.eventListeners.get(event)!.push(callback);
    }

    off(event: string, callback: (data: any) => void): void {
        const listeners = this.eventListeners.get(event);
        if (listeners) {
            const index = listeners.indexOf(callback);
            if (index !== -1) listeners.splice(index, 1);
        }
    }

    emit(event: string, data: any): void {
        const listeners = this.eventListeners.get(event);
        if (listeners) {
            listeners.forEach(callback => {
                try {
                    callback(data);
                } catch (e) {
                    console.error(`Error in event handler for ${event}:`, e);
                }
            });
        }
    }

    setupEventHandlers(): void {
        if (!this.htmlCanvasElement) return;
        this.htmlCanvasElement.addEventListener('mousedown', this.handlePointerDown.bind(this));
        this.htmlCanvasElement.addEventListener('mouseup', this.handlePointerUp.bind(this));
    }

    private removeEventHandlers(): void {
        if (!this.htmlCanvasElement) return;
        this.htmlCanvasElement.removeEventListener('mousedown', this.handlePointerDown.bind(this));
        this.htmlCanvasElement.removeEventListener('mouseup', this.handlePointerUp.bind(this));
    }

    private getCanvasCoordinates(clientX: number, clientY: number): { x: number, y: number } {
        if (!this.htmlCanvasElement) return {x: 0, y: 0};

        const rect = this.htmlCanvasElement.getBoundingClientRect();
        const scaleX = this.htmlCanvasElement.width / rect.width;
        const scaleY = this.htmlCanvasElement.height / rect.height;

        return {
            x: (clientX - rect.left) * scaleX,
            y: (clientY - rect.top) * scaleY
        };
    }

    private handlePointerDown(event: MouseEvent): void {
        const {x, y} = this.getCanvasCoordinates(event.clientX, event.clientY);
        const hitObject = this.hitTest(x, y);

        if (hitObject) {
            const eventData = {target: hitObject, x, y, originalEvent: event};
            this.emit('pointerdown', eventData);

            if (typeof (hitObject as any).emit === 'function') {
                (hitObject as any).emit('pointerdown', eventData);
            }
        }
    }

    private handlePointerUp(event: MouseEvent): void {
        const {x, y} = this.getCanvasCoordinates(event.clientX, event.clientY);
        const hitObject = this.hitTest(x, y);

        if (hitObject) {
            console.log("Отпускание кнопки " + hitObject);
            this.emit('pointerup', {target: hitObject, x, y, originalEvent: event});

            if (typeof (hitObject as any).emit === 'function') {
                (hitObject as any).emit('pointerup', {target: hitObject, x, y, originalEvent: event});
            }
        }
    }

    private hitTest(x: number, y: number): PIXI.Graphics | null {
        for (const [graphics, data] of this.graphicsObjects.entries()) {
            if (!graphics.visible || (graphics as any).eventMode !== 'static') continue;

            const wt = data.worldTransform;
            if (!wt) continue;

            // Находим обратную матрицу
            const determinant = wt.a * wt.d - wt.b * wt.c;
            if (Math.abs(determinant) < 0.0001) continue;

            const invA = wt.d / determinant;
            const invB = -wt.b / determinant;
            const invC = -wt.c / determinant;
            const invD = wt.a / determinant;
            const invTx = (wt.c * wt.ty - wt.d * wt.tx) / determinant;
            const invTy = (wt.b * wt.tx - wt.a * wt.ty) / determinant;

            // Переводим координаты в локальное пространство Graphics
            const localX = x * invA + y * invC + invTx;
            const localY = x * invB + y * invD + invTy;

            // Проверяем попадание в фигуру
            if (this.isPointInShape(data, localX, localY)) {
                return graphics;
            }
        }
        return null;
    }

    private isPointInShape(data: any, x: number, y: number): boolean {
        // Для прямоугольника
        if (data.isRect && data.rect) {
            const rect = data.rect;
            return x >= rect.x && x <= rect.x + rect.width &&
                y >= rect.y && y <= rect.y + rect.height;
        }

        // Для круга
        if (data.isCircle && data.circle) {
            const circle = data.circle;
            const dx = x - circle.x;
            const dy = y - circle.y;
            return (dx * dx + dy * dy) <= (circle.radius * circle.radius);
        }

        // Fallback: используем bounding box
        if (data.bounds) {
            return x >= data.bounds.minX && x <= data.bounds.maxX &&
                y >= data.bounds.minY && y <= data.bounds.maxY;
        }

        return false;
    }

    render(container: PIXI.Container): void {
        if (!this.surface) {
            console.warn('SkiaPixiWrapper: surface not set');
            return;
        }

        try {
            if (typeof (container as any).updateTransform === 'function') {
                (container as any).updateTransform();
            }
        } catch (e) {
            console.warn('Failed to update PIXI transforms before Skia render', e);
        }

        const canvas = this.surface.getCanvas() as any;
        if (!canvas) return;

        // Очистка
        canvas.clear(this.canvasKit.Color(255, 255, 255, 0));

        // Рендерим
        this.renderDisplayObject(container, canvas);

        this.surface.flush();
    }

    private renderDisplayObject(obj: PIXI.DisplayObject, canvas: Canvas) {
        if (!obj.visible) {
            console.log(obj.visible);
            return;
        }
        console.log("Рисуем");

        canvas.save();

        this.applyPixiTransformToSkiaCanvas(obj, canvas);
        console.log("Transform применен");
        console.log("Тип " + typeof obj);

        if (obj instanceof PIXI.Sprite) {
            this.drawSprite(obj, canvas);
        } else if (obj instanceof PIXI.Graphics) {
            console.log('Вызов drawGraphics');
            this.drawGraphics(obj, canvas);
        } else if ((obj as PIXI.Container).children) {
            // Container — рекурсивный обход
            console.log("Тип PIXI.Container");
            const container = obj as PIXI.Container;
            console.log(container);
            console.log(container.children);
            console.log(container.children?.length ?? "Пустой children");
            for (const child of container.children) {
                console.log("Цикл для children");
                this.renderDisplayObject(child, canvas);
            }
        } else {
            console.log("Не правильный тип" + obj);
            // другое — можно добавить обработчики для Mesh, SimpleMesh, TilingSprite и т.д.
        }

        canvas.restore();
        console.log("Метод renderDisplayObject завершен");
    }

    private applyPixiTransformToSkiaCanvas(obj: PIXI.DisplayObject, canvas: any) {
        const wt = obj.transform?.worldTransform ?? obj.worldTransform;
        if (!wt) return;

        console.log('Transform matrix:', wt.a, wt.b, wt.c, wt.d, wt.tx, wt.ty);

        const scaleX = Math.hypot(wt.a, wt.b);
        const scaleY = Math.hypot(wt.c, wt.d);
        const angle = Math.atan2(wt.b, wt.a);

        canvas.translate(wt.tx, wt.ty);

        // Затем поворачиваем
        if (Math.abs(angle) > 0.0001) {
            canvas.rotate(angle);
        }

        // Затем масштабируем
        if (Math.abs(scaleX - 1) > 0.0001 || Math.abs(scaleY - 1) > 0.0001) {
            canvas.scale(scaleX, scaleY);
        }
    }

    private drawSprite(sprite: PIXI.Sprite, canvas: any) {
        const tex = sprite.texture;
        if (!tex || !tex.baseTexture) return;

        const source = (tex.baseTexture as any).resource?.source ?? (tex as any).resource?.source ?? tex.baseTexture?.resource;

        const skImage = this.skImageFromTextureSource(source);
        if (!skImage) return;

        const w = (sprite.width && sprite.width > 0) ? sprite.width : (tex.orig ? tex.orig.width : tex.width);
        const h = (sprite.height && sprite.height > 0) ? sprite.height : (tex.orig ? tex.orig.height : tex.height);

        const paint = new this.canvasKit.Paint();
        paint.setAntiAlias(true);

        // drawImageRect ожидает определённые структуры — API CanvasKit может отличаться, адаптируйте
        try {
            // Пример: drawImageRect(image, srcRect, dstRect, sampling, paint)
            const src = this.canvasKit.LTRBRect(0, 0, skImage.width(), skImage.height());
            const dst = this.canvasKit.LTRBRect(0, 0, w, h);
            canvas.drawImageRect(skImage, src, dst, this.canvasKit.FilterMode.Linear, paint);
        } catch (e) {
            // fallback: если API другой, используйте drawImage/ drawImageRect по-другому
            canvas.drawImage(skImage, 0, 0, paint);
        }

        // Освобождение paint (если нужно)
        paint.delete();
    }

    private drawGraphics(graphics: PIXI.Graphics, canvas: any) {
        console.log('drawGraphics');
        console.log('Graphics position:', graphics.x, graphics.y);
        console.log('Graphics scale:', graphics.scale.x, graphics.scale.y);
        console.log('Graphics rotation:', graphics.rotation);
        // Достаём графические данные — в Pixi это geometry.graphicsData
        // В зависимости от версии Pixi API может отличаться (geometry/_graphicsData). Проверьте в вашем проекте.
        const geometryAny: GraphicsGeometry = graphics.geometry;
        const gdata: PIXI.GraphicsData[] = geometryAny?.graphicsData;
        if (!gdata || !Array.isArray(gdata)) {
            return;
        }

        for (const gd of gdata) {
            const shape: PIXI.IShape = gd.shape;
            const fill = gd.fillStyle.visible;
            const fillColor = gd.fillStyle.color;
            const lineColor = gd.lineStyle.color;
            const lineWidth = gd.lineStyle.width ?? 1;

            // Конвертация фигуры в Skia Path
            const builder: any = new (this.canvasKit as any).PathBuilder();
            let shapeData: any = {};

            if (shape.type === PIXI.SHAPES.RECT || ('x' in shape && 'y' in shape && 'width' in shape && 'height' in shape && 'rotation' in shape)) {
                const x = (shape as any).x;
                const y = (shape as any).y;
                const w = (shape as any).width;
                const h = (shape as any).height;
                console.log("x" + x + " y " + y + " w " + w + " h " + h);
                builder.moveTo(x, y);
                builder.lineTo(x + w, y);
                builder.lineTo(x + w, y + h);
                builder.lineTo(x, y + h);
                builder.close();
                shapeData = {
                    isRect: true,
                    rect: {x: x, y: y, width: w, height: h},
                    bounds: {
                        minX: x,
                        minY: y,
                        maxX: x + w,
                        maxY: y + h
                    }
                };
            } else if (shape.type === PIXI.SHAPES.CIRC || ('radius' in shape && 'x' in shape && 'y' in shape && !('width' in shape))) {
                if (typeof builder.addCircle === 'function') {
                    builder.addCircle(shape.x as number, shape.y as number, shape.radius as number);
                }
                shapeData = {
                    isCircle: true,
                    circle: {x: shape.x, y: shape.y, radius: shape.radius},
                    bounds: {
                        minX: shape.x - shape.radius,
                        minY: shape.y - shape.radius,
                        maxX: shape.x + shape.radius,
                        maxY: shape.y + shape.radius
                    }
                };
            } else if (shape.type === PIXI.SHAPES.POLY) {
                console.log("Линия " + shape.points[0]);
                builder.moveTo(shape.points[0], shape.points[1]);
                builder.lineTo(shape.points[2], shape.points[3]);
                shapeData = {
                    isLine: true,
                    bounds: {
                        minX: shape.points[0],
                        minY: shape.points[1],
                        maxX: shape.points[2],
                        maxY: shape.points[3]
                    }
                };
            }

            let path;
            try {
                if (typeof builder.detach === 'function') {
                    path = builder.detach();
                    console.log('Path after detach:', path);
                } else if (typeof builder.detachAndDelete === 'function') {
                    path = builder.detachAndDelete();
                    console.log('Path after detachAndDelete:', path);
                } else if (typeof builder.copy === 'function') {
                    path = builder.copy();
                } else if (typeof builder.snapshot === 'function') {
                    path = builder.snapshot();
                } else {
                    path = builder;
                }
            } catch (e) {
                console.warn('Failed to detach PathBuilder', e);
                path = null;
            }

            if (path) {

                const wt = graphics.transform?.worldTransform ?? graphics.worldTransform;
                this.graphicsObjects.set(graphics, {
                    path: path,
                    worldTransform: wt ? new PIXI.Matrix(wt.a, wt.b, wt.c, wt.d, wt.tx, wt.ty) : new PIXI.Matrix(),
                    ...shapeData
                });

                if (fill) {
                    console.log('Drawing fill...');
                    const paint = new this.canvasKit.Paint();
                    paint.setStyle(this.canvasKit.PaintStyle.Fill);
                    const rgba = this.pixiColorToRgba(fillColor, gd.fillStyle.alpha ?? 1);
                    console.log('Fill color (rgba):', rgba);
                    paint.setColor(rgba);
                    canvas.drawPath(path, paint);
                    paint.delete();
                }

                if (lineWidth > 0) {
                    console.log('Drawing stroke...');
                    const stroke = new this.canvasKit.Paint();
                    stroke.setStyle(this.canvasKit.PaintStyle.Stroke);
                    stroke.setStrokeWidth(lineWidth);
                    stroke.setColor(this.pixiColorToRgba(lineColor, gd.fillStyle.alpha ?? 1));
                    canvas.drawPath(path, stroke);
                    stroke.delete();
                }
            }


            // Удаляем builder, если возможно
            try {
                if (typeof builder.delete === 'function') builder.delete();
            } catch (e) {
                /* ignore */
            }
        }
    }

    private pixiColorToRgba(hex: number, alpha: number = 1) {
        // PIXI хранит цвет как integer 0xRRGGBB
        const r = (hex >> 16) & 0xff;
        const g = (hex >> 8) & 0xff;
        const b = hex & 0xff;
        return this.canvasKit.Color(r, g, b, alpha);
    }

    private skImageFromTextureSource(source: any): any /*SkImage | null*/ {
        if (!source) return null;

        // Если source уже Canvas/Image/Video, многие CanvasKit сборки имеют MakeImageFromCanvasImageSource
        // Попробуем универсальный путь: рисуем source в offscreen canvas и создаём SkImage
        try {
            // Создаём offscreen (или обычный) canvas
            const off = document.createElement('canvas');
            off.width = (source.width || source.naturalWidth || 0) as number;
            off.height = (source.height || source.naturalHeight || 0) as number;
            if (off.width === 0 || off.height === 0) return null;
            const ctx = off.getContext('2d');
            if (!ctx) return null;
            ctx.clearRect(0, 0, off.width, off.height);
            ctx.drawImage(source as CanvasImageSource, 0, 0, off.width, off.height);

            // CanvasKit API: MakeImageFromCanvasImageSource (если доступен)
            if ((this.canvasKit as any).MakeImageFromCanvasImageSource) {
                return (this.canvasKit as any).MakeImageFromCanvasImageSource(off);
            }

            // Или можно получить dataURL и feed to MakeImageFromEncoded
            if ((this.canvasKit as any).MakeImageFromEncoded) {
                const dataUrl = off.toDataURL('image/png');
                // strip prefix
                const base64 = dataUrl.split(',')[1];
                const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
                return (this.canvasKit as any).MakeImageFromEncoded(bytes);
            }

            return null;
        } catch (e) {
            console.warn('skImageFromTextureSource error', e);
            return null;
        }
    }


}
