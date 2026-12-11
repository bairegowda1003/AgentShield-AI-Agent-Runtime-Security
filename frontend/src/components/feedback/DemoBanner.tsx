import React from 'react';
import { FlaskConical } from 'lucide-react';

interface DemoBannerProps {
  message: string;
  tag?: string;
}

export const DemoBanner: React.FC<DemoBannerProps> = ({
  message,
  tag = 'FRONTEND DEMONSTRATION',
}) => {
  return (
    <div className="demo-banner" role="note" aria-label="Simulation notice">
      <div className="demo-banner-left">
        <FlaskConical size={16} className="demo-banner-icon" aria-hidden="true" />
        <span>{message}</span>
      </div>
      <span className="demo-banner-tag">{tag}</span>
    </div>
  );
};
