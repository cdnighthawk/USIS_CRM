import React, { useRef, useEffect, useState } from 'react';
import { Box, Typography, Button, Alert } from '@mui/material';
import DrawIcon from '@mui/icons-material/Draw';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutline';

interface Props {
  signatureData: string | null;
  onSignatureChange: (dataUrl: string | null) => void;
}

const StepSignature: React.FC<Props> = ({ signatureData, onSignatureChange }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [isEmpty, setIsEmpty] = useState(!signatureData);

  // Load existing signature if resuming
  useEffect(() => {
    if (signatureData && canvasRef.current) {
      const img = new Image();
      img.onload = () => {
        const ctx = canvasRef.current?.getContext('2d');
        if (ctx) ctx.drawImage(img, 0, 0);
      };
      img.src = signatureData;
      setIsEmpty(false);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const getPos = (e: React.MouseEvent | React.TouchEvent) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    if ('touches' in e) {
      return { x: e.touches[0].clientX - rect.left, y: e.touches[0].clientY - rect.top };
    }
    return { x: (e as React.MouseEvent).clientX - rect.left, y: (e as React.MouseEvent).clientY - rect.top };
  };

  const startDraw = (e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    drawing.current = true;
    const { x, y } = getPos(e);
    ctx.beginPath();
    ctx.moveTo(x, y);
  };

  const draw = (e: React.MouseEvent | React.TouchEvent) => {
    e.preventDefault();
    if (!drawing.current) return;
    const ctx = canvasRef.current?.getContext('2d');
    if (!ctx) return;
    const { x, y } = getPos(e);
    ctx.strokeStyle = '#1C2B4A';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineTo(x, y);
    ctx.stroke();
    setIsEmpty(false);
  };

  const endDraw = () => {
    if (!drawing.current) return;
    drawing.current = false;
    const dataUrl = canvasRef.current?.toDataURL('image/png') || null;
    onSignatureChange(isEmpty ? null : dataUrl);
  };

  const clearCanvas = () => {
    const ctx = canvasRef.current?.getContext('2d');
    if (ctx && canvasRef.current) {
      ctx.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height);
    }
    setIsEmpty(true);
    onSignatureChange(null);
  };

  return (
    <Box>
      <Typography variant="h6" fontWeight={700} sx={{ color: '#1C2B4A', mb: 0.5 }}>
        Digital Signature
      </Typography>
      <Typography variant="body2" sx={{ color: '#666', mb: 3 }}>
        By signing below you confirm that all information provided is accurate and complete to the best of your knowledge.
        This signature has the same legal effect as a handwritten signature.
      </Typography>

      <Alert severity="info" sx={{ mb: 3, fontSize: '0.8rem' }}>
        Use your mouse or touchpad to draw your signature in the box below.
      </Alert>

      <Box
        sx={{
          border: '2px solid',
          borderColor: isEmpty ? '#DDE3EE' : '#1C2B4A',
          borderRadius: 2,
          overflow: 'hidden',
          cursor: 'crosshair',
          background: '#FAFAFA',
          position: 'relative',
          userSelect: 'none',
          mb: 2,
        }}
      >
        {isEmpty && (
          <Box sx={{
            position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
            pointerEvents: 'none',
          }}>
            <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1, opacity: 0.35 }}>
              <DrawIcon sx={{ fontSize: 40, color: '#1C2B4A' }} />
              <Typography variant="caption" sx={{ color: '#1C2B4A' }}>Draw your signature here</Typography>
            </Box>
          </Box>
        )}
        <canvas
          ref={canvasRef}
          width={700}
          height={160}
          style={{ display: 'block', width: '100%', height: 160 }}
          onMouseDown={startDraw}
          onMouseMove={draw}
          onMouseUp={endDraw}
          onMouseLeave={endDraw}
          onTouchStart={startDraw}
          onTouchMove={draw}
          onTouchEnd={endDraw}
        />
      </Box>

      <Box sx={{ display: 'flex', gap: 1 }}>
        <Button
          variant="outlined" size="small" startIcon={<DeleteOutlineIcon />}
          onClick={clearCanvas}
          sx={{ color: '#888', borderColor: '#CCC' }}
        >
          Clear Signature
        </Button>
        {!isEmpty && (
          <Typography variant="caption" sx={{ color: '#388E3C', alignSelf: 'center', ml: 1 }}>
            ✓ Signature captured
          </Typography>
        )}
      </Box>
    </Box>
  );
};

export default StepSignature;
