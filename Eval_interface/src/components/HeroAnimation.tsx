import React, { useRef, useEffect } from 'react';

interface Node {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

const HeroAnimation: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = canvas.offsetWidth;
    let height = canvas.offsetHeight;
    canvas.width = width;
    canvas.height = height;

    const numNodes = 30;
    const nodes: Node[] = [];

    // Colors
    const primaryColor = '#1865c1';
    const secondaryColor = '#2f7ad8';
    const backgroundColor = '#F8F9FC';

    // Create nodes with random initial positions and velocities
    for (let i = 0; i < numNodes; i++) {
      nodes.push({
        x: Math.random() * width,
        y: Math.random() * height,
        z: Math.random() * width, // Z-axis for 3D effect
        vx: (Math.random() - 0.5) * 0.3,
        vy: (Math.random() - 0.5) * 0.3,
        vz: (Math.random() - 0.5) * 0.3,
      });
    }

    const draw = () => {
      ctx.clearRect(0, 0, width, height);

      // Update node positions
      nodes.forEach(node => {
        node.x += node.vx;
        node.y += node.vy;
        node.z += node.vz;

        // Boundary checks to keep nodes on screen
        if (node.x < 0 || node.x > width) node.vx *= -1;
        if (node.y < 0 || node.y > height) node.vy *= -1;
        if (node.z < 0 || node.z > width) node.vz *= -1;
      });

      // Draw connections
      for (let i = 0; i < numNodes; i++) {
        for (let j = i + 1; j < numNodes; j++) {
          const ni = nodes[i];
          const nj = nodes[j];

          const dist = Math.sqrt(
            Math.pow(ni.x - nj.x, 2) + Math.pow(ni.y - nj.y, 2) + Math.pow(ni.z - nj.z, 2)
          );
          
          const maxDist = width / 4;

          if (dist < maxDist) {
            const opacity = 1 - dist / maxDist;

            const gradient = ctx.createLinearGradient(ni.x, ni.y, nj.x, nj.y);
            gradient.addColorStop(0, primaryColor);
            gradient.addColorStop(1, secondaryColor);
            
            ctx.beginPath();
            ctx.moveTo(ni.x, ni.y);
            ctx.lineTo(nj.x, nj.y);
            ctx.strokeStyle = gradient;
            ctx.globalAlpha = opacity * 0.5; // Make lines semi-transparent
            ctx.lineWidth = 0.5;
            ctx.stroke();
          }
        }
      }
      ctx.globalAlpha = 1; // Reset global alpha

      // Draw nodes
      nodes.forEach(node => {
        const scale = (node.z + width) / (2 * width); // Simple perspective scaling
        const radius = 2 * scale;
        
        ctx.beginPath();
        ctx.arc(node.x, node.y, radius, 0, 2 * Math.PI);
        ctx.fillStyle = primaryColor;
        ctx.fill();
      });

      requestAnimationFrame(draw);
    };

    const handleResize = () => {
      width = canvas.offsetWidth;
      height = canvas.offsetHeight;
      canvas.width = width;
      canvas.height = height;
    };
    
    window.addEventListener('resize', handleResize);
    
    draw();

    return () => {
      window.removeEventListener('resize', handleResize);
      // No need to cancel animation frame as component unmounts
    };
  }, []);

  return (
    <canvas 
      ref={canvasRef} 
      className="absolute top-0 right-0 h-full w-full md:w-1/2 opacity-60" 
      style={{ zIndex: -1 }} 
    />
  );
};

export default HeroAnimation;
