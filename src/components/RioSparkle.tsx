import React from 'react';
import { HuskyLogo } from './HuskyLogo';

interface RioSparkleProps {
  className?: string;
  size?: number;
  animate?: boolean;
}

export const RioSparkle: React.FC<RioSparkleProps> = ({
  className = '',
  size = 24,
  animate = false,
}) => {
  return <HuskyLogo className={className} size={size} animate={animate} />;
};
