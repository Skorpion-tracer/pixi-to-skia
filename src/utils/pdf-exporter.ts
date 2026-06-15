import * as PIXI from 'pixi.js';
import jsPDF from 'jspdf';

export class PdfExporter {

    public async exportToPDF(width: number, height: number, container: PIXI.Container): Promise<Uint8Array> {
        try {
            console.log('Starting PDF export...');
            const doc = new jsPDF({
                orientation: width > height ? 'l' : 'p',
                unit: 'pt',
                format: [width, height]
            });

            // Рекурсивная функция для обхода контейнера
            const processContainer = async (container: PIXI.Container) => {
                for (const child of container.children) {
                    if (child instanceof PIXI.Graphics) {
                        // Рендерим каждую фигуру
                        child.geometry.graphicsData.forEach(data => {
                            // Получаем данные о положении фигуры
                            const transform = child.transform.worldTransform;

                            // Обрабатываем линии
                            if (data.lineStyle.visible && data.points && data.points.length >= 4) {
                                const color = this.convertToRGB(data.lineStyle.color);
                                doc.setDrawColor(color.r, color.g, color.b);
                                doc.setLineWidth(data.lineStyle.width);

                                // Получаем координаты линии
                                let startX = transform.tx + data.points[0];
                                let startY = transform.ty + data.points[1];
                                let endX = transform.tx + data.points[2];
                                let endY = transform.ty + data.points[3];

                                // Если есть поворот, поворачиваем точки
                                if (child.angle !== 0) {
                                    const centerX = (startX + endX) / 2;
                                    const centerY = (startY + endY) / 2;

                                    const startPoint = {
                                        x: centerX + (startX - centerX) * Math.cos(child.angle * Math.PI / 180) - (startY - centerY) * Math.sin(child.angle * Math.PI / 180),
                                        y: centerY + (startX - centerX) * Math.sin(child.angle * Math.PI / 180) + (startY - centerY) * Math.cos(child.angle * Math.PI / 180)
                                    };
                                    const endPoint = {
                                        x: centerX + (endX - centerX) * Math.cos(child.angle * Math.PI / 180) - (endY - centerY) * Math.sin(child.angle * Math.PI / 180),
                                        y: centerY + (endX - centerX) * Math.sin(child.angle * Math.PI / 180) + (endY - centerY) * Math.cos(child.angle * Math.PI / 180)
                                    };

                                    startX = startPoint.x;
                                    startY = startPoint.y;
                                    endX = endPoint.x;
                                    endY = endPoint.y;
                                }

                                // Рисуем линию
                                doc.line(startX, startY, endX, endY);
                            }

                            // Обрабатываем фигуры
                            if (data.shape instanceof PIXI.Rectangle) {
                                const rect = data.shape as PIXI.Rectangle;
                                // локальные координаты прямоугольника (в пространстве graphics)
                                const lx = rect.x;
                                const ly = rect.y;
                                const lw = rect.width;
                                const lh = rect.height;

                                // матрица worldTransform контейнера (полная)
                                const wt = transform ?? {a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0};

                                // функция применения матрицы к точке
                                const applyTransform = (px: number, py: number) => {
                                    const xT = (wt.a ?? 1) * px + (wt.c ?? 0) * py + (wt.tx ?? 0);
                                    const yT = (wt.b ?? 0) * px + (wt.d ?? 1) * py + (wt.ty ?? 0);
                                    return {x: xT, y: yT};
                                };

                                // четыре вершины прямоугольника после трансформации
                                const p0 = applyTransform(lx, ly);
                                const p1 = applyTransform(lx + lw, ly);
                                const p2 = applyTransform(lx + lw, ly + lh);
                                const p3 = applyTransform(lx, ly + lh);
                                const corners = [p0, p1, p2, p3];

                                // Zаливка (если есть)
                                if (data.fillStyle && data.fillStyle.visible) {
                                    const color = this.convertToRGB(data.fillStyle.color);
                                    doc.setFillColor(color.r, color.g, color.b);

                                    // Попробуем векторно: если поддерживается polygon
                                    if (typeof (doc as any).polygon === 'function') {
                                        const polyPoints = corners.map(p => [p.x, p.y]);
                                        try {
                                            (doc as any).polygon(polyPoints, 'F');
                                        } catch (e) {
                                            // fallback: rasterize
                                            const off = document.createElement('canvas');
                                            off.width = width;
                                            off.height = height;
                                            const ctx = off.getContext('2d');
                                            if (ctx) {
                                                ctx.fillStyle = `rgba(${color.r}, ${color.g}, ${color.b}, 1)`;
                                                ctx.beginPath();
                                                corners.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
                                                ctx.closePath();
                                                ctx.fill();
                                                const dataUrl = off.toDataURL('image/png');
                                                doc.addImage(dataUrl, 'PNG', 0, 0, width, height);
                                            }
                                        }
                                    } else {
                                        // raster fallback
                                        const off = document.createElement('canvas');
                                        off.width = width;
                                        off.height = height;
                                        const ctx = off.getContext('2d');
                                        if (ctx) {
                                            ctx.fillStyle = `rgba(${color.r}, ${color.g}, ${color.b}, 1)`;
                                            ctx.beginPath();
                                            corners.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
                                            ctx.closePath();
                                            ctx.fill();
                                            const dataUrl = off.toDataURL('image/png');
                                            doc.addImage(dataUrl, 'PNG', 0, 0, width, height);
                                        }
                                    }
                                }

                                // Контур / Stroke (если задан)
                                if (data.lineStyle && data.lineStyle.visible && (data.lineStyle.width ?? 0) > 0) {
                                    const strokeColor = this.convertToRGB(data.lineStyle.color);
                                    doc.setDrawColor(strokeColor.r, strokeColor.g, strokeColor.b);
                                    doc.setLineWidth(data.lineStyle.width ?? 1);

                                    // Рисуем четыре ребра
                                    for (let i = 0; i < 4; i++) {
                                        const a = corners[i];
                                        const b = corners[(i + 1) % 4];
                                        doc.line(a.x, a.y, b.x, b.y);
                                    }
                                }
                            } else if (data.shape instanceof PIXI.Circle) {
                                let x = transform.tx + data.shape.x;
                                let y = transform.ty + data.shape.y;
                                const radius = data.shape.radius * Math.abs(transform.a);

                                if (data.fillStyle.visible) {
                                    const color = this.convertToRGB(data.fillStyle.color);
                                    doc.setFillColor(color.r, color.g, color.b);

                                    // Круг остается кругом при любом повороте,
                                    // нужно только правильно позиционировать центр
                                    if (child.angle !== 0) {
                                        const bounds = child.getBounds();
                                        const centerX = bounds.x + bounds.width / 2;
                                        const centerY = bounds.y + bounds.height / 2;
                                        const rotated = {
                                            x: centerX + (x - centerX) * Math.cos(child.angle * Math.PI / 180) - (y - centerY) * Math.sin(child.angle * Math.PI / 180),
                                            y: centerY + (x - centerX) * Math.sin(child.angle * Math.PI / 180) + (y - centerY) * Math.cos(child.angle * Math.PI / 180)
                                        };
                                        x = rotated.x;
                                        y = rotated.y;
                                    }

                                    doc.circle(x, y, radius, 'F');
                                }
                            }

                            const shapeAny: any = data.shape;
                            const wt = child.transform?.worldTransform ?? {a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0};

                            if (shapeAny && shapeAny.points && (shapeAny.type === (PIXI as any).SHAPES?.POLY || Array.isArray(shapeAny.points))) {
                                // Составляем массив трансформированных точек
                                const pts: Array<{ x: number; y: number }> = [];
                                for (let i = 0; i < shapeAny.points.length; i += 2) {
                                    const px = shapeAny.points[i];
                                    const py = shapeAny.points[i + 1];
                                    const txp = (wt.a ?? 1) * px + (wt.c ?? 0) * py + (wt.tx ?? 0);
                                    const typ = (wt.b ?? 0) * px + (wt.d ?? 1) * py + (wt.ty ?? 0);
                                    pts.push({x: txp, y: typ});
                                }

                                const isClosed = !!shapeAny.close; // PIXI.Polygon может иметь флаг close
                                const hasStroke = data.lineStyle && data.lineStyle.visible;
                                const hasFill = data.fillStyle && data.fillStyle.visible;

                                // Отрисовка заливки (если есть) — сначала попытаемся векторно через doc.polygon (если доступно)
                                if (hasFill) {
                                    const fillColor = this.convertToRGB(data.fillStyle.color);
                                    doc.setFillColor(fillColor.r, fillColor.g, fillColor.b);

                                    // Если есть метод polygon (некоторые версии jsPDF поддерживают), используем его
                                    if (typeof (doc as any).polygon === 'function') {
                                        // polygon ожидает массив [ [x,y], [x,y], ... ] или плоский массив в некоторых реализациях
                                        const polyPoints = pts.map(p => [p.x, p.y]);
                                        try {
                                            (doc as any).polygon(polyPoints, 'F');
                                        } catch (e) {
                                            // fallback ниже
                                            try {
                                                (doc as any).polygon(polyPoints);
                                            } catch (_) {
                                                // fallback в raster
                                                const off = document.createElement('canvas');
                                                off.width = width;
                                                off.height = height;
                                                const ctx = off.getContext('2d');
                                                if (ctx) {
                                                    ctx.fillStyle = `rgba(${fillColor.r}, ${fillColor.g}, ${fillColor.b}, 1)`;
                                                    ctx.beginPath();
                                                    pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
                                                    if (isClosed) ctx.closePath();
                                                    ctx.fill();
                                                    const dataUrl = off.toDataURL('image/png');
                                                    doc.addImage(dataUrl, 'PNG', 0, 0, width, height);
                                                }
                                            }
                                        }
                                    } else {
                                        // fallback: rasterize polygon to canvas и вставить картинкой
                                        const fillColor = this.convertToRGB(data.fillStyle.color);
                                        const off = document.createElement('canvas');
                                        off.width = width;
                                        off.height = height;
                                        const ctx = off.getContext('2d');
                                        if (ctx) {
                                            ctx.fillStyle = `rgba(${fillColor.r}, ${fillColor.g}, ${fillColor.b}, 1)`;
                                            ctx.beginPath();
                                            pts.forEach((p, i) => i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y));
                                            if (isClosed) ctx.closePath();
                                            ctx.fill();
                                            const dataUrl = off.toDataURL('image/png');
                                            doc.addImage(dataUrl, 'PNG', 0, 0, width, height);
                                        }
                                    }
                                }

                                // Отрисовка контура/линий
                                if (hasStroke) {
                                    const color = this.convertToRGB(data.lineStyle.color);
                                    doc.setDrawColor(color.r, color.g, color.b);
                                    doc.setLineWidth(data.lineStyle.width ?? 1);

                                    for (let i = 0; i < pts.length - 1; i++) {
                                        const p0 = pts[i];
                                        const p1 = pts[i + 1];
                                        doc.line(p0.x, p0.y, p1.x, p1.y);
                                    }
                                    if (isClosed && pts.length > 1) {
                                        const pLast = pts[pts.length - 1];
                                        const pFirst = pts[0];
                                        doc.line(pLast.x, pLast.y, pFirst.x, pFirst.y);
                                    }
                                }

                                // Пропускаем дальнейшую стандартную обработку этой graphicsData
                                return;
                            }

                        });
                    } else if (child instanceof PIXI.Sprite) {
                        await this.addSpriteToPDF(doc, child);
                    } /*else if (child instanceof PIXI.Container) {
                        // Рендерим все элементы внутри контейнера
                        this.dra(child);
                    }*/
                }
            };

            // Обрабатываем все объекты
            await processContainer(container);

            // Возвращаем PDF как Uint8Array
            const pdfData = doc.output('arraybuffer');
            return new Uint8Array(pdfData);
        } catch (error) {
            console.error('Error exporting to PDF:', error);
            throw error;
        }
    }

    private async addSpriteToPDF(doc: any, sprite: PIXI.Sprite): Promise<void> {
        if (!sprite.texture.baseTexture.resource.src) {
            console.warn('Sprite has no image src');
            return;
        }

        try {
            // Загружаем изображение как base64
            const response = await fetch(sprite.texture.baseTexture.resource.src);
            const blob = await response.blob();
            const base64 = await new Promise<string>((resolve) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result as string);
                reader.readAsDataURL(blob);
            });

            // Получаем трансформации
            const transform = sprite.transform.worldTransform;
            let x = transform.tx;
            let y = transform.ty;
            const width = sprite.texture.baseTexture.width * transform.a;
            const height = sprite.texture.baseTexture.height * transform.d;

            // Если есть поворот, вычисляем новые координаты
            if (sprite.angle !== 0) {
                const bounds = sprite.getBounds();
                const centerX = bounds.x + bounds.width / 2;
                const centerY = bounds.y + bounds.height / 2;
                const angle = sprite.angle * Math.PI / 180;
                const cos = Math.cos(angle);
                const sin = Math.sin(angle);

                // Вычисляем смещение относительно центра
                const dx = x - centerX;
                const dy = y - centerY;

                // Поворачиваем точку вокруг центра
                x = centerX + (dx * cos - dy * sin);
                y = centerY + (dx * sin + dy * cos);
            }

            // Добавляем изображение в PDF
            doc.addImage(base64, 'PNG', x, y, width, height, undefined, sprite.angle);
        } catch (error) {
            console.error('Error adding sprite to PDF:', error);
        }
    }

    private convertToRGB(color: number): { r: number, g: number, b: number } {
        return {
            r: (color >> 16) & 0xFF,
            g: (color >> 8) & 0xFF,
            b: color & 0xFF
        };
    }
}