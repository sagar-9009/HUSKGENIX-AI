package com.husk9.rio2.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Fill
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

@Composable
fun BlueFuturisticHuskyLogo(size: Dp = 36.dp) {
    Box(
        modifier = Modifier.size(size),
        contentAlignment = Alignment.Center
    ) {
        Canvas(modifier = Modifier.size(size)) {
            val w = size.toPx()
            val h = size.toPx()

            // Left Ear
            val leftEar = Path().apply {
                moveTo(w * 0.16f, h * 0.08f)
                lineTo(w * 0.37f, h * 0.37f)
                lineTo(w * 0.14f, h * 0.45f)
                close()
            }
            drawPath(leftEar, color = Color(0xFF0F172A))
            drawPath(leftEar, color = Color(0xFF00F0FF), style = Stroke(width = 1.5f))

            // Right Ear
            val rightEar = Path().apply {
                moveTo(w * 0.84f, h * 0.08f)
                lineTo(w * 0.63f, h * 0.37f)
                lineTo(w * 0.86f, h * 0.45f)
                close()
            }
            drawPath(rightEar, color = Color(0xFF0F172A))
            drawPath(rightEar, color = Color(0xFF00F0FF), style = Stroke(width = 1.5f))

            // Main Face Polygon
            val face = Path().apply {
                moveTo(w * 0.37f, h * 0.33f)
                lineTo(w * 0.50f, h * 0.23f)
                lineTo(w * 0.63f, h * 0.33f)
                lineTo(w * 0.73f, h * 0.48f)
                lineTo(w * 0.67f, h * 0.67f)
                lineTo(w * 0.50f, h * 0.77f)
                lineTo(w * 0.33f, h * 0.67f)
                lineTo(w * 0.27f, h * 0.48f)
                close()
            }
            drawPath(face, color = Color(0xFF1E293B))
            drawPath(face, color = Color(0xFF38BDF8), style = Stroke(width = 1.5f))

            // Glowing Center Diamond
            val diamond = Path().apply {
                moveTo(w * 0.50f, h * 0.27f)
                lineTo(w * 0.56f, h * 0.44f)
                lineTo(w * 0.50f, h * 0.52f)
                lineTo(w * 0.44f, h * 0.44f)
                close()
            }
            drawPath(diamond, color = Color(0xFF2563EB))
            drawPath(diamond, color = Color(0xFF00F0FF), style = Stroke(width = 1.0f))

            // Eyes / Visor
            val visor = Path().apply {
                moveTo(w * 0.29f, h * 0.50f)
                lineTo(w * 0.50f, h * 0.56f)
                lineTo(w * 0.71f, h * 0.50f)
                lineTo(w * 0.69f, h * 0.58f)
                lineTo(w * 0.50f, h * 0.65f)
                lineTo(w * 0.31f, h * 0.58f)
                close()
            }
            drawPath(visor, color = Color(0xFF00F0FF))

            // Eye highlights
            drawCircle(Color.White, radius = 2f, center = Offset(w * 0.40f, h * 0.55f))
            drawCircle(Color.White, radius = 2f, center = Offset(w * 0.60f, h * 0.55f))
        }
    }
}
