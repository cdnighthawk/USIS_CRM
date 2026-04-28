import React, { useEffect, useRef } from 'react';
import * as pdfjsLib from 'pdfjs-dist';
import { Box, Modal } from '@mui/material';

interface HighPerformancePdfViewerProps {
  pdfUrl: string;
  fileName?: string;
  open?: boolean;
  onClose?: () => void;
  projectId?: number;
  drawings?: any[];
}

const HighPerformancePdfViewer: React.FC<HighPerformancePdfViewerProps> = ({
  pdfUrl,
  fileName,
  open = false,
  onClose,
  projectId,
  drawings
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!canvasRef.current || !pdfUrl) return;

    const loadPDF = async () => {
      try {
        const pdf = await pdfjsLib.getDocument(pdfUrl).promise;
        const page = await pdf.getPage(1);
        const viewport = page.getViewport({ scale: 1.0 });
        
        const canvas = canvasRef.current;
        if (!canvas) return;

        const context = canvas.getContext('2d');
        if (!context) return;
        
        canvas.height = viewport.height;
        canvas.width = viewport.width;
        
        await page.render({
          canvasContext: context,
          viewport: viewport,
          canvas: canvas
        }).promise;
      } catch (error) {
        console.error('Error loading PDF:', error);
      }
    };

    loadPDF();
  }, [pdfUrl]);

  const content = (
    <Box sx={{ width: '100%', height: '100%', overflow: 'auto', bgcolor: 'background.paper' }}>
      <canvas ref={canvasRef} style={{ display: 'block', margin: 'auto' }} />
    </Box>
  );

  return open ? (
    <Modal
      open={open}
      onClose={onClose}
      aria-labelledby="pdf-viewer-modal"
      sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
    >
      {content}
    </Modal>
  ) : content;
};

export default HighPerformancePdfViewer;