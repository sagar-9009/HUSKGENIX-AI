import { jsPDF } from 'jspdf';
import { Conversation, UserProfile, ChatMessage } from '../types';

function toPdfSafeText(input: string): string {
  if (!input) return '';
  return input
    .replace(/\r\n/g, '\n')
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/\u2014/g, ' -- ')
    .replace(/\u2013/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u2192/g, '->')
    .replace(/\u2190/g, '<-')
    .replace(/\u00A0/g, ' ')
    // Keep printable ASCII, newlines, tabs, and basic Latin-1 characters supported by built-in PDF Helvetica/Courier
    .replace(/[^\x09\x0A\x20-\x7E\u00A1-\u00FF\u2022]/g, '');
}

function getModelDisplayName(modelUsed?: string): string {
  switch (modelUsed) {
    case 'husk9-studio':
      return 'Creative Studio';
    case 'rio-1.0':
      return 'Rio 1.0';
    case 'rio-thinking':
      return 'RIO 9.0 Thinking';
    case 'rio-flash':
      return 'RIO 9.0 Flash';
    case 'rio-ultra':
    default:
      return 'RIO 9.0 ULTRA';
  }
}

interface ContentBlock {
  kind: 'thinking' | 'code' | 'text';
  lang?: string;
  body: string;
}

function parseMessageBlocks(rawText: string): ContentBlock[] {
  const blocks: ContentBlock[] = [];
  let working = rawText || '';

  // Extract <thinking>...</thinking> blocks first
  const thinkingRegex = /<thinking>([\s\S]*?)<\/thinking>/gi;
  let lastIdx = 0;
  const intermediate: Array<{ kind: 'thinking' | 'raw'; body: string }> = [];
  let tMatch: RegExpExecArray | null;

  while ((tMatch = thinkingRegex.exec(working)) !== null) {
    if (tMatch.index > lastIdx) {
      intermediate.push({ kind: 'raw', body: working.slice(lastIdx, tMatch.index) });
    }
    if (tMatch[1]?.trim()) {
      intermediate.push({ kind: 'thinking', body: tMatch[1].trim() });
    }
    lastIdx = tMatch.index + tMatch[0].length;
  }
  if (lastIdx < working.length) {
    intermediate.push({ kind: 'raw', body: working.slice(lastIdx) });
  }

  const codeRegex = /```([a-zA-Z0-9_+-]*)\s*\r?\n([\s\S]*?)```/g;
  for (const part of intermediate) {
    if (part.kind === 'thinking') {
      blocks.push({ kind: 'thinking', body: part.body });
      continue;
    }
    const seg = part.body;
    let cLast = 0;
    let cMatch: RegExpExecArray | null;
    codeRegex.lastIndex = 0;
    while ((cMatch = codeRegex.exec(seg)) !== null) {
      if (cMatch.index > cLast) {
        const txt = seg.slice(cLast, cMatch.index).trim();
        if (txt) blocks.push({ kind: 'text', body: txt });
      }
      blocks.push({
        kind: 'code',
        lang: (cMatch[1] || 'code').toUpperCase(),
        body: cMatch[2].replace(/\s+$/, ''),
      });
      cLast = cMatch.index + cMatch[0].length;
    }
    if (cLast < seg.length) {
      const tail = seg.slice(cLast).trim();
      if (tail) blocks.push({ kind: 'text', body: tail });
    }
  }

  return blocks;
}

function stripInlineMarkdown(line: string): string {
  return line
    .replace(/!\[([^\]]*)\]\([^\)]+\)/g, '[Image: $1]')
    .replace(/\[([^\]]+)\]\(([^\)]+)\)/g, '$1 ($2)')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_([^_]+)_/g, '$1');
}

async function prepareImageForPdf(
  dataUrl: string
): Promise<{ dataUrl: string; format: 'PNG' | 'JPEG'; width: number; height: number } | null> {
  if (typeof window === 'undefined' || !dataUrl) return null;
  const fullUrl = dataUrl.startsWith('data:') ? dataUrl : `data:image/jpeg;base64,${dataUrl}`;

  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const w = img.naturalWidth || 400;
        const h = img.naturalHeight || 300;
        const canvas = document.createElement('canvas');
        const maxDim = 1000;
        const scale = Math.min(1, maxDim / Math.max(w, h));
        canvas.width = Math.max(1, Math.round(w * scale));
        canvas.height = Math.max(1, Math.round(h * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const jpegUrl = canvas.toDataURL('image/jpeg', 0.86);
        resolve({
          dataUrl: jpegUrl,
          format: 'JPEG',
          width: canvas.width,
          height: canvas.height,
        });
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = fullUrl;
  });
}

function buildSafeFilename(title: string): string {
  const slug = (title || 'conversation')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const dateStamp = new Date().toISOString().slice(0, 10);
  return `huskgenix-${slug || 'chat'}-${dateStamp}.pdf`;
}

export async function exportConversationToPdf(
  conversation: Conversation,
  user?: Pick<UserProfile, 'name' | 'email'>
): Promise<void> {
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 42;
  const contentWidth = pageWidth - marginX * 2;
  const bottomLimit = pageHeight - 52;
  let y = 0;

  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > bottomLimit) {
      doc.addPage();
      y = 44;
    }
  };

  // --- Top Branded Header Banner ---
  doc.setFillColor(9, 9, 11); // Obsidian Black #09090B
  doc.rect(0, 0, pageWidth, 86, 'F');

  // Electric Blue accent strip
  doc.setFillColor(67, 139, 255); // #438BFF
  doc.rect(0, 86, pageWidth, 3, 'F');

  doc.setTextColor(98, 217, 255); // #62D9FF
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('HUSKGENIX  |  CONVERSATION EXPORT', marginX, 28);

  const safeTitle = toPdfSafeText(conversation.title || 'Untitled Conversation');
  doc.setTextColor(245, 245, 247); // #F5F5F7
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  const titleLines = doc.splitTextToSize(safeTitle, contentWidth) as string[];
  doc.text(titleLines.slice(0, 2), marginX, 49);

  const exportedAt = new Date().toLocaleString([], {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
  const metaLine = toPdfSafeText(
    `User: ${user?.name || 'Guest'}  |  Messages: ${conversation.messages.length}  |  Exported: ${exportedAt}`
  );
  doc.setTextColor(161, 161, 170); // #A1A1AA
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(metaLine, marginX, 74);

  y = 112;

  const renderMessage = async (msg: ChatMessage) => {
    const isUser = msg.role === 'user';
    const senderLabel = isUser
      ? toPdfSafeText(user?.name || 'You')
      : getModelDisplayName(msg.modelUsed);
    const timeStr = new Date(msg.timestamp || Date.now()).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    });

    ensureSpace(48);

    // Role Badge Header Strip
    doc.setFillColor(isUser ? 241 : 236, isUser ? 245 : 249, isUser ? 249 : 255);
    doc.roundedRect(marginX, y, contentWidth, 22, 4, 4, 'F');

    // Left vertical accent indicator
    doc.setFillColor(isUser ? 71 : 0, isUser ? 85 : 185, isUser ? 105 : 230);
    doc.rect(marginX, y, 4, 22, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(isUser ? 30 : 7, isUser ? 41 : 17, isUser ? 59 : 31);
    doc.text(senderLabel, marginX + 12, y + 14.5);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    doc.setTextColor(100, 116, 139);
    doc.text(timeStr, pageWidth - marginX - 8, y + 14.5, { align: 'right' });

    y += 32;

    // Attached Images (if any)
    if (msg.images && msg.images.length > 0) {
      for (const img of msg.images) {
        const prepared = await prepareImageForPdf(img.data);
        if (prepared) {
          const maxImgW = Math.min(240, contentWidth);
          const ratio = prepared.height / Math.max(1, prepared.width);
          const drawW = maxImgW;
          const drawH = Math.min(180, drawW * ratio);
          ensureSpace(drawH + 14);
          try {
            doc.addImage(prepared.dataUrl, prepared.format, marginX + 8, y, drawW, drawH);
            y += drawH + 10;
          } catch {
            // Skip malformed image gracefully
          }
        }
      }
    }

    // Parse & render message text blocks
    const blocks = parseMessageBlocks(msg.text || '');
    for (const block of blocks) {
      if (block.kind === 'thinking') {
        const safeThink = toPdfSafeText(block.body);
        if (!safeThink) continue;
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(9);
        const lines = doc.splitTextToSize(safeThink, contentWidth - 24) as string[];
        ensureSpace(24);
        doc.setTextColor(100, 116, 139);
        doc.setFont('helvetica', 'bold');
        doc.text('[Reasoning Process]', marginX + 10, y);
        y += 13;
        doc.setFont('helvetica', 'italic');
        for (const line of lines) {
          ensureSpace(13);
          doc.text(line, marginX + 14, y);
          y += 12.5;
        }
        y += 6;
      } else if (block.kind === 'code') {
        const safeCode = toPdfSafeText(block.body);
        const codeLines = doc.splitTextToSize(safeCode || ' ', contentWidth - 24) as string[];
        const lineHeight = 11.5;

        // Render code label
        ensureSpace(28);
        doc.setFillColor(13, 13, 16); // Obsidian Sidebar #0D0D10
        doc.roundedRect(marginX + 6, y, contentWidth - 12, 18, 3, 3, 'F');
        doc.setFont('courier', 'bold');
        doc.setFontSize(8);
        doc.setTextColor(98, 217, 255); // #62D9FF
        doc.text(toPdfSafeText(block.lang || 'CODE'), marginX + 14, y + 12);
        y += 20;

        // Render code lines in chunked boxes so long code spans pages cleanly
        let idx = 0;
        while (idx < codeLines.length) {
          const remainingHeight = bottomLimit - y - 10;
          const fitLines = Math.max(1, Math.floor((remainingHeight - 12) / lineHeight));
          const chunk = codeLines.slice(idx, idx + fitLines);
          const boxHeight = chunk.length * lineHeight + 12;

          doc.setFillColor(9, 9, 11); // Obsidian Black #09090B
          doc.roundedRect(marginX + 6, y, contentWidth - 12, boxHeight, 3, 3, 'F');
          doc.setFont('courier', 'normal');
          doc.setFontSize(8.5);
          doc.setTextColor(245, 245, 247);

          let lineY = y + 13;
          for (const cLine of chunk) {
            doc.text(cLine, marginX + 14, lineY);
            lineY += lineHeight;
          }
          y += boxHeight + 6;
          idx += chunk.length;
          if (idx < codeLines.length) {
            doc.addPage();
            y = 44;
          }
        }
        y += 4;
      } else {
        const rawLines = block.body.split('\n');
        for (const rawLine of rawLines) {
          const trimmed = rawLine.trim();
          if (!trimmed) {
            y += 6;
            continue;
          }

          const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
          if (headingMatch) {
            const level = headingMatch[1].length;
            const cleanHeading = toPdfSafeText(stripInlineMarkdown(headingMatch[2]));
            const fontSize = level === 1 ? 13 : level === 2 ? 11.5 : 10.5;
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(fontSize);
            doc.setTextColor(11, 25, 48);
            const hLines = doc.splitTextToSize(cleanHeading, contentWidth - 12) as string[];
            for (const hl of hLines) {
              ensureSpace(fontSize + 6);
              doc.text(hl, marginX + 8, y);
              y += fontSize + 4;
            }
            y += 2;
            continue;
          }

          const bulletMatch = trimmed.match(/^[-*]\s+(.+)$/);
          const cleanText = toPdfSafeText(
            stripInlineMarkdown(bulletMatch ? `\u2022  ${bulletMatch[1]}` : trimmed)
          );
          if (!cleanText) continue;

          doc.setFont('helvetica', 'normal');
          doc.setFontSize(10);
          doc.setTextColor(30, 41, 59);
          const indent = bulletMatch ? marginX + 16 : marginX + 8;
          const wrapW = contentWidth - (indent - marginX) - 4;
          const wrapped = doc.splitTextToSize(cleanText, wrapW) as string[];
          for (const wLine of wrapped) {
            ensureSpace(15);
            doc.text(wLine, indent, y);
            y += 14.5;
          }
        }
        y += 4;
      }
    }

    // Grounding sources if present
    if (msg.groundingSources && msg.groundingSources.length > 0) {
      ensureSpace(24);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      doc.setTextColor(2, 132, 199);
      doc.text('Referenced Sources:', marginX + 8, y);
      y += 12;

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(71, 85, 105);
      for (const src of msg.groundingSources) {
        if (!src.uri) continue;
        const srcText = toPdfSafeText(`- ${src.title || src.uri}: ${src.uri}`);
        const srcLines = doc.splitTextToSize(srcText, contentWidth - 20) as string[];
        for (const sl of srcLines) {
          ensureSpace(12);
          doc.text(sl, marginX + 14, y);
          y += 11;
        }
      }
      y += 4;
    }

    // Subtle divider between messages
    y += 6;
    ensureSpace(12);
    doc.setDrawColor(226, 232, 240);
    doc.setLineWidth(0.5);
    doc.line(marginX, y, pageWidth - marginX, y);
    y += 16;
  };

  for (const message of conversation.messages) {
    await renderMessage(message);
  }

  // Add consistent footers with page numbers across all pages
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.5);
    doc.line(marginX, pageHeight - 36, pageWidth - marginX, pageHeight - 36);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('HUSKGENIX · RIO 9.0 ULTRA', marginX, pageHeight - 22);
    doc.text(`Page ${p} of ${totalPages}`, pageWidth - marginX, pageHeight - 22, { align: 'right' });
  }

  doc.save(buildSafeFilename(conversation.title));
}
