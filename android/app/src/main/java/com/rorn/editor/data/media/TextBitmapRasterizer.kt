package com.rorn.editor.data.media

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.graphics.Typeface
import android.util.LruCache
import com.rorn.editor.domain.model.RornFontFamily
import com.rorn.editor.domain.model.TextAlignment
import com.rorn.editor.domain.model.TextOverlayStyle
import kotlin.math.ceil
import kotlin.math.roundToInt

/**
 * Renders [TextOverlayStyle] into reusable ARGB_8888 Bitmaps cached in an [LruCache]
 * so both live OpenGL ES preview textures and Media3 export [BitmapOverlay]s render identical
 * custom typography, strokes, shadows, alignments, and translucent pure-black backing pills.
 */
object TextBitmapRasterizer {

    private val bitmapCache = LruCache<Int, Bitmap>(16)

    fun styleHashKey(style: TextOverlayStyle): Int = style.hashCode()

    fun getOrRenderBitmap(style: TextOverlayStyle, density: Float = 2.5f): Bitmap {
        val key = styleHashKey(style)
        bitmapCache.get(key)?.let { cached ->
            if (!cached.isRecycled) return cached
        }
        val rendered = renderBitmapInternal(style, density)
        bitmapCache.put(key, rendered)
        return rendered
    }

    private fun renderBitmapInternal(style: TextOverlayStyle, density: Float): Bitmap {
        val textContent = style.text.ifBlank { " " }
        val lines = textContent.split("\n")

        val typefaceStyle = when {
            style.fontFamily.bold && style.fontFamily.italic -> Typeface.BOLD_ITALIC
            style.fontFamily.bold -> Typeface.BOLD
            style.fontFamily.italic -> Typeface.ITALIC
            else -> Typeface.NORMAL
        }
        val typeface = Typeface.create(style.fontFamily.systemName, typefaceStyle)
        val textPx = (style.fontSizeSp * density).coerceIn(22f, 220f)

        val fillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            this.typeface = typeface
            textSize = textPx
            color = style.textColorHex.toInt()
            letterSpacing = style.letterSpacingEm.coerceIn(-0.05f, 0.35f)
            style.strokeWidthDp.takeIf { it > 0.1f }?.let { strokeWidth ->
                strokeJoin = Paint.Join.ROUND
                strokeCap = Paint.Cap.ROUND
            }
            if (style.shadowEnabled) {
                setShadowLayer(
                    style.shadowRadiusDp * density,
                    0f,
                    2f * density,
                    style.shadowColorHex.toInt(),
                )
            }
        }

        val strokePaint = if (style.strokeWidthDp > 0.1f) {
            Paint(Paint.ANTI_ALIAS_FLAG).apply {
                this.typeface = typeface
                textSize = textPx
                letterSpacing = fillPaint.letterSpacing
                this.style = Paint.Style.STROKE
                strokeWidth = style.strokeWidthDp * density * 1.4f
                strokeJoin = Paint.Join.ROUND
                strokeCap = Paint.Cap.ROUND
                color = style.strokeColorHex.toInt()
            }
        } else {
            null
        }

        val fm = fillPaint.fontMetrics
        val lineHeight = (fm.descent - fm.ascent) * 1.15f
        val maxLineW = lines.maxOfOrNull { fillPaint.measureText(it) } ?: textPx
        val padX = (22f * density) + (style.strokeWidthDp * density) + if (style.shadowEnabled) style.shadowRadiusDp * density else 0f
        val padY = (14f * density) + (style.strokeWidthDp * density) + if (style.shadowEnabled) style.shadowRadiusDp * density else 0f

        val bmpW = ceil((maxLineW + padX * 2f).toDouble()).toInt().coerceIn(64, 1440)
        val bmpH = ceil((lineHeight * lines.size + padY * 2f).toDouble()).toInt().coerceIn(48, 720)

        val bitmap = Bitmap.createBitmap(bmpW, bmpH, Bitmap.Config.ARGB_8888)
        bitmap.eraseColor(Color.TRANSPARENT)
        val canvas = Canvas(bitmap)

        if (style.backingPillEnabled) {
            val pillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = style.backingPillColorHex.toInt()
                this.style = Paint.Style.FILL
            }
            val inset = 2f * density
            val rect = RectF(inset, inset, bmpW - inset, bmpH - inset)
            val radius = 14f * density
            canvas.drawRoundRect(rect, radius, radius, pillPaint)
        }

        val alignX: Float
        val paintAlign: Paint.Align
        when (style.alignment) {
            TextAlignment.LEFT -> {
                alignX = padX
                paintAlign = Paint.Align.LEFT
            }
            TextAlignment.CENTER -> {
                alignX = bmpW * 0.5f
                paintAlign = Paint.Align.CENTER
            }
            TextAlignment.RIGHT -> {
                alignX = bmpW - padX
                paintAlign = Paint.Align.RIGHT
            }
        }
        fillPaint.textAlign = paintAlign
        strokePaint?.textAlign = paintAlign

        var baselineY = padY - fm.ascent
        for (line in lines) {
            strokePaint?.let { canvas.drawText(line, alignX, baselineY, it) }
            canvas.drawText(line, alignX, baselineY, fillPaint)
            baselineY += lineHeight
        }

        return bitmap
    }

    fun clearCache() {
        bitmapCache.evictAll()
    }
}
