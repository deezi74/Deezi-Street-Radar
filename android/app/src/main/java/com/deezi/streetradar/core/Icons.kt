package com.deezi.streetradar.core

import android.graphics.*
import androidx.car.app.model.CarIcon
import androidx.core.graphics.drawable.IconCompat

/** Map markers and car-screen icons, drawn in code so the app needs no image files. */
object Icons {
    private fun bmp(size: Int, draw: (Canvas, Float) -> Unit): Bitmap {
        val b = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
        draw(Canvas(b), size.toFloat())
        return b
    }

    private fun paint(color: Int, stroke: Float = 0f) = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        this.color = color
        if (stroke > 0) { style = Paint.Style.STROKE; strokeWidth = stroke; strokeCap = Paint.Cap.ROUND; strokeJoin = Paint.Join.ROUND }
    }

    /** Round map pin for a spot kind with a small glyph, like the web app's blips. */
    fun spot(kind: Kind, size: Int = 72): Bitmap = bmp(size) { c, s ->
        val r = s / 2f
        c.drawCircle(r, r, r - 2, paint(0xCC000000.toInt()))
        c.drawCircle(r, r, r - 6, paint(kind.color))
        c.drawCircle(r, r, r - 6, paint(Color.WHITE, s * 0.05f))
        val w = paint(Color.WHITE, s * 0.07f)
        when (kind) {
            Kind.POLICE -> star(c, r, r, r * 0.5f, paint(Color.WHITE))
            Kind.REDLIGHT -> { c.drawRoundRect(r - s * 0.12f, r - s * 0.24f, r + s * 0.12f, r + s * 0.24f, 6f, 6f, w)
                c.drawCircle(r, r - s * 0.11f, s * 0.05f, paint(Color.WHITE)) }
            Kind.ALPR -> { c.drawRoundRect(r - s * 0.24f, r - s * 0.12f, r + s * 0.24f, r + s * 0.12f, 6f, 6f, w)
                val t = paint(Color.WHITE); t.textSize = s * 0.16f; t.textAlign = Paint.Align.CENTER; t.typeface = Typeface.DEFAULT_BOLD
                c.drawText("LPR", r, r + s * 0.06f, t) }
            else -> { c.drawRoundRect(r - s * 0.2f, r - s * 0.12f, r + s * 0.12f, r + s * 0.12f, 6f, 6f, w)
                val p = Path(); p.moveTo(r + s * 0.12f, r - s * 0.04f); p.lineTo(r + s * 0.24f, r - s * 0.12f)
                p.lineTo(r + s * 0.24f, r + s * 0.12f); p.lineTo(r + s * 0.12f, r + s * 0.04f); c.drawPath(p, w) }
        }
    }

    /** Driver report marker: a colored diamond-topped pin with the report's first letter, like the web app's report blips. */
    fun report(t: ReportType, size: Int = 76): Bitmap = bmp(size) { c, s ->
        val r = s / 2f
        val rect = android.graphics.RectF(s * 0.08f, s * 0.08f, s * 0.92f, s * 0.92f)
        c.drawRoundRect(rect, s * 0.22f, s * 0.22f, paint(0xCC000000.toInt()))
        val inner = android.graphics.RectF(s * 0.13f, s * 0.13f, s * 0.87f, s * 0.87f)
        c.drawRoundRect(inner, s * 0.18f, s * 0.18f, paint(t.color))
        c.drawRoundRect(inner, s * 0.18f, s * 0.18f, paint(Color.WHITE, s * 0.05f))
        val p = paint(if (t == ReportType.ROADWORK || t == ReportType.CAMERA) Color.BLACK else Color.WHITE)
        p.textSize = s * 0.42f; p.textAlign = Paint.Align.CENTER; p.typeface = Typeface.DEFAULT_BOLD
        val letter = when (t) { ReportType.POLICE -> "P"; ReportType.ACCIDENT -> "!"; ReportType.CAMERA -> "C"; ReportType.ROADWORK -> "W"; ReportType.HAZARD -> "H" }
        c.drawText(letter, r, r + s * 0.15f, p)
    }

    private fun star(c: Canvas, cx: Float, cy: Float, rad: Float, p: Paint) {
        val path = Path()
        for (i in 0 until 10) {
            val a = Math.PI / 2 + i * Math.PI / 5
            val rr = if (i % 2 == 0) rad else rad * 0.45f
            val x = cx + (rr * Math.cos(a)).toFloat(); val y = cy - (rr * Math.sin(a)).toFloat()
            if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        path.close(); c.drawPath(path, p)
    }

    /** The car's GTA-style radar arrow (points up = north before the map rotates it). */
    fun meArrow(size: Int = 96): Bitmap = bmp(size) { c, s ->
        val p = Path()
        p.moveTo(s / 2, s * 0.08f); p.lineTo(s * 0.86f, s * 0.88f); p.lineTo(s / 2, s * 0.68f); p.lineTo(s * 0.14f, s * 0.88f); p.close()
        c.drawPath(p, paint(0x99000000.toInt()).apply { maskFilter = BlurMaskFilter(s * 0.06f, BlurMaskFilter.Blur.NORMAL) })
        c.drawPath(p, paint(0xFFFFFFFF.toInt()))
        c.drawPath(p, paint(0xFF1A1A1A.toInt(), s * 0.04f))
    }

    fun waypoint(size: Int = 80): Bitmap = bmp(size) { c, s ->
        val p = Path(); p.moveTo(s / 2, s * 0.96f)
        p.cubicTo(s * 0.1f, s * 0.55f, s * 0.12f, s * 0.08f, s / 2, s * 0.06f)
        p.cubicTo(s * 0.88f, s * 0.08f, s * 0.9f, s * 0.55f, s / 2, s * 0.96f); p.close()
        c.drawPath(p, paint(0xFFC04DFF.toInt())); c.drawPath(p, paint(Color.WHITE, s * 0.05f))
        c.drawCircle(s / 2, s * 0.38f, s * 0.12f, paint(Color.WHITE))
    }

    fun car(b: Bitmap): CarIcon = CarIcon.Builder(IconCompat.createWithBitmap(b)).build()

    /** Simple white line icons for car buttons. */
    fun button(kind: String, size: Int = 96): Bitmap = bmp(size) { c, s ->
        val w = paint(Color.WHITE, s * 0.09f)
        val m = s * 0.25f
        when (kind) {
            "plus" -> { c.drawLine(s / 2, m, s / 2, s - m, w); c.drawLine(m, s / 2, s - m, s / 2, w) }
            "minus" -> c.drawLine(m, s / 2, s - m, s / 2, w)
            "center" -> { c.drawCircle(s / 2, s / 2, s * 0.22f, w); c.drawCircle(s / 2, s / 2, s * 0.07f, paint(Color.WHITE))
                c.drawLine(s / 2, s * 0.1f, s / 2, s * 0.24f, w); c.drawLine(s / 2, s * 0.76f, s / 2, s * 0.9f, w)
                c.drawLine(s * 0.1f, s / 2, s * 0.24f, s / 2, w); c.drawLine(s * 0.76f, s / 2, s * 0.9f, s / 2, w) }
            "search" -> { c.drawCircle(s * 0.42f, s * 0.42f, s * 0.2f, w); c.drawLine(s * 0.57f, s * 0.57f, s * 0.8f, s * 0.8f, w) }
            "radar" -> { c.drawCircle(s / 2, s / 2, s * 0.3f, w); c.drawCircle(s / 2, s / 2, s * 0.12f, w); c.drawLine(s / 2, s / 2, s * 0.78f, s * 0.3f, w) }
            else -> c.drawCircle(s / 2, s / 2, s * 0.2f, w)
        }
    }

    /** Turn arrows for the car's turn card. */
    fun maneuver(key: String, size: Int = 128): Bitmap = bmp(size) { c, s ->
        val w = paint(Color.WHITE, s * 0.1f)
        val fill = paint(Color.WHITE)
        val k = s / 24f
        fun head(x: Float, y: Float, dx: Float, dy: Float) {
            // arrow head at (x,y) pointing along (dx,dy)
            val len = 5f * k; val l = kotlin.math.sqrt(dx * dx + dy * dy); val ux = dx / l; val uy = dy / l
            val p = Path(); p.moveTo(x + ux * len * 0.6f, y + uy * len * 0.6f)
            p.lineTo(x - ux * len * 0.6f - uy * len * 0.7f, y - uy * len * 0.6f + ux * len * 0.7f)
            p.lineTo(x - ux * len * 0.6f + uy * len * 0.7f, y - uy * len * 0.6f - ux * len * 0.7f); p.close()
            c.drawPath(p, fill)
        }
        val p = Path()
        when (key) {
            "left", "sharp left" -> { p.moveTo(16 * k, 22 * k); p.lineTo(16 * k, 13 * k); p.quadTo(16 * k, 9 * k, 12 * k, 9 * k); p.lineTo(7 * k, 9 * k)
                c.drawPath(p, w); head(5 * k, 9 * k, -1f, 0f) }
            "right", "sharp right" -> { p.moveTo(8 * k, 22 * k); p.lineTo(8 * k, 13 * k); p.quadTo(8 * k, 9 * k, 12 * k, 9 * k); p.lineTo(17 * k, 9 * k)
                c.drawPath(p, w); head(19 * k, 9 * k, 1f, 0f) }
            "slight left" -> { p.moveTo(15 * k, 22 * k); p.lineTo(15 * k, 14 * k); p.lineTo(9 * k, 7 * k); c.drawPath(p, w); head(7.5f * k, 5.3f * k, -0.7f, -0.8f) }
            "slight right" -> { p.moveTo(9 * k, 22 * k); p.lineTo(9 * k, 14 * k); p.lineTo(15 * k, 7 * k); c.drawPath(p, w); head(16.5f * k, 5.3f * k, 0.7f, -0.8f) }
            "uturn" -> { p.moveTo(16 * k, 22 * k); p.lineTo(16 * k, 9 * k); p.quadTo(16 * k, 4 * k, 12 * k, 4 * k); p.quadTo(8 * k, 4 * k, 8 * k, 9 * k); p.lineTo(8 * k, 14 * k)
                c.drawPath(p, w); head(8 * k, 16 * k, 0f, 1f) }
            "round" -> { c.drawCircle(12 * k, 10 * k, 4.5f * k, w); c.drawLine(12 * k, 22 * k, 12 * k, 14.5f * k, w); head(16.5f * k, 6 * k, 0.6f, -0.8f) }
            "arrive" -> { val q = Path(); q.moveTo(12 * k, 22 * k); q.cubicTo(5 * k, 15 * k, 5 * k, 3 * k, 12 * k, 3 * k); q.cubicTo(19 * k, 3 * k, 19 * k, 15 * k, 12 * k, 22 * k); q.close()
                c.drawPath(q, fill); c.drawCircle(12 * k, 10 * k, 2.6f * k, paint(Color.BLACK)) }
            else -> { c.drawLine(12 * k, 22 * k, 12 * k, 6 * k, w); head(12 * k, 4 * k, 0f, -1f) }
        }
    }
}
