import { useEffect, useRef } from 'react';
import { createStageController, type StageController } from './stageController';

export interface WebGLStageProps {
  /** Active scene index: 0=hero, 1=modules, 2=interface, 3=download. */
  activeScene: number;
  /** Increments on each triggered scene transition or menu open to fire the chromatic halftone dissolve wave. */
  transitionTick: number;
  /** Whether the fullscreen menu overlay is open (triggers gentle dissolve + dim). */
  menuOpen: boolean;
}

export function WebGLStage({ activeScene, transitionTick, menuOpen }: WebGLStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const controllerRef = useRef<StageController | null>(null);
  const initialRef = useRef({ activeScene, transitionTick, menuOpen });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const controller = createStageController(canvas, initialRef.current);
    controllerRef.current = controller;
    return () => {
      controller?.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    controllerRef.current?.setActiveScene(activeScene);
  }, [activeScene]);

  useEffect(() => {
    controllerRef.current?.setTransitionTick(transitionTick);
  }, [transitionTick]);

  useEffect(() => {
    controllerRef.current?.setMenuOpen(menuOpen);
  }, [menuOpen]);

  return <canvas ref={canvasRef} className="webgl-canvas" aria-hidden="true" />;
}
