import React, { useState } from 'react';
import {
  X,
  Gamepad2,
  LayoutDashboard,
  Palette,
  Rocket,
  Play,
} from 'lucide-react';
import { HuskyLogo } from './HuskyLogo';

interface CreateNewAppModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreateApp: (appName: string, prompt: string, kind?: 'app' | 'game' | 'code') => void;
}

export const CreateNewAppModal: React.FC<CreateNewAppModalProps> = ({
  isOpen,
  onClose,
  onCreateApp,
}) => {
  const [appName, setAppName] = useState('');
  const [category, setCategory] = useState<string>('gta-game');
  const [description, setDescription] = useState('');

  if (!isOpen) return null;

  const APP_TEMPLATES = [
    {
      id: 'gta-game',
      name: '3D GTA V City Driver',
      icon: Gamepad2,
      color: 'from-amber-500 to-red-600',
      sampleName: 'Cyber Los Santos 3D Driver',
      samplePrompt:
        'Build a playable 3D Open-World City Car Driving and Action Game using Three.js (from CDN https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js) with index.html, styles.css, and game.js. High Graphics Features: A drivable sports car with realistic acceleration, braking, and drift physics (WASD/Arrow keys), 3rd person chase camera with smooth damping, a textured 3D city grid with skyscrapers, night streetlights and glowing headlights, particle exhaust smoke, speed/gear HUD, mini-map radar, sound effects with Web Audio API, and full playable 60fps performance.',
    },
    {
      id: 'neon-racer',
      name: '3D Cyberpunk Racer',
      icon: Rocket,
      color: 'from-purple-500 to-pink-600',
      sampleName: 'Neon Horizon 3D Overdrive',
      samplePrompt:
        'Build an ultra-fast high-graphics 3D Synthwave Highway Racing game using Three.js across index.html, styles.css, and game.js. Features: Neon glowing grid highway, futuristic hovercraft or sports car with tilt animations, nitro boost (Spacebar) with screen shake and speed lines, traffic cars to dodge, score & combo drift counter, procedural retro synthwave audio via Web Audio API, and day/night cyberpunk color palette.',
    },
    {
      id: 'space-game',
      name: '3D Space Dogfight',
      icon: Gamepad2,
      color: 'from-blue-600 to-cyan-500',
      sampleName: 'Starstrike 3D Galaxy Combat',
      samplePrompt:
        'Build a high-graphics 3D Space Flight Combat simulator using Three.js with modular index.html, styles.css, and game.js files. Features: Starfighter with 6DOF roll/pitch/yaw controls, laser cannons with glowing particle projectiles, procedural asteroid field with collision physics, enemy drones with targeting crosshairs, shield and hull integrity meters, and procedural laser sound effects.',
    },
    {
      id: 'website',
      name: 'Modern Website',
      icon: Rocket,
      color: 'from-cyan-500 to-blue-600',
      sampleName: 'AeroTech Frontier Agency',
      samplePrompt:
        'Build a high-end, award-winning modern responsive website across index.html, styles.css, and app.js using Tailwind CSS CDN. Include an interactive hero section with 3D-styled animated gradients, feature showcase grid with hover micro-interactions, interactive pricing calculator, testimonial slider, FAQ accordion, contact form with validation, and smooth scroll navigation.',
    },
    {
      id: 'dashboard',
      name: 'Interactive App',
      icon: LayoutDashboard,
      color: 'from-blue-500 to-cyan-600',
      sampleName: 'Financial Portfolio Matrix',
      samplePrompt:
        'Build a complete interactive Financial Portfolio Dashboard project with index.html, styles.css, and app.js. Include live simulated asset price updates with green/red flashes, interactive SVG/Canvas price charts, asset allocation pie breakdown, transaction log, and dark mode UI using modern CSS.',
    },
    {
      id: 'custom',
      name: 'Custom Idea',
      icon: Palette,
      color: 'from-amber-500 to-orange-600',
      sampleName: 'My Dream Creation',
      samplePrompt: '',
    },
  ];

  const currentTemplate = APP_TEMPLATES.find((t) => t.id === category) || APP_TEMPLATES[0];

  const handleSelectCategory = (catId: any) => {
    setCategory(catId);
    const tmpl = APP_TEMPLATES.find((t) => t.id === catId);
    if (tmpl && tmpl.id !== 'custom' && !description) {
      setAppName(tmpl.sampleName);
      setDescription(tmpl.samplePrompt);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = appName.trim() || currentTemplate.sampleName;
    const finalDesc = description.trim() || currentTemplate.samplePrompt || `Build interactive app "${finalName}"`;
    const detectedKind: 'app' | 'game' | 'code' = category.includes('game') || category.includes('racer')
      ? 'game'
      : 'app';

    const fullPrompt = `Project Name: "${finalName}".\n\nRequirements:\n${finalDesc}`;

    onCreateApp(finalName, fullPrompt, detectedKind);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-4 bg-black/75 backdrop-blur-sm">
      <div className="w-full max-w-2xl max-h-[92dvh] overflow-y-auto overscroll-contain rounded-2xl sm:rounded-3xl bg-[var(--husk-surface)] border border-[var(--husk-border)] shadow-2xl p-4 sm:p-6 text-[var(--husk-text)] space-y-5 sm:space-y-6">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-[var(--husk-border)]">
          <div className="flex items-center gap-2.5 min-w-0">
            <HuskyLogo size={34} />
            <div className="min-w-0">
              <h2 className="text-lg sm:text-xl font-bold text-[var(--husk-text)] tracking-tight">Creative Studio · App Builder</h2>
              <p className="text-xs text-[var(--husk-text-muted)] mt-0.5">
                RIO 9.0 ULTRA will engineer and launch your interactive web app in Live Preview.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="husk-modal-close"
            aria-label="Close App Builder"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Category Chooser */}
          <div>
            <label className="block text-xs font-semibold text-[var(--husk-text-muted)] uppercase tracking-wider mb-2">
              1. Choose App Type
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
              {APP_TEMPLATES.map((tmpl) => {
                const Icon = tmpl.icon;
                const isSelected = category === tmpl.id;
                return (
                  <button
                    key={tmpl.id}
                    type="button"
                    onClick={() => handleSelectCategory(tmpl.id)}
                    className={`flex flex-col items-center justify-center p-3 rounded-2xl border text-center transition-colors ${
                      isSelected
                        ? 'border-[#438BFF] bg-[#438BFF]/12 text-[var(--husk-text)] shadow-[0_0_14px_rgba(67,139,255,0.16)]'
                        : 'border-[var(--husk-border)] bg-[var(--husk-surface-2)] text-[var(--husk-text-muted)] hover:border-[#438BFF]/35 hover:text-[var(--husk-text)]'
                    }`}
                  >
                    <Icon className={`w-5 h-5 mb-1.5 ${isSelected ? 'text-[#438BFF] dark:text-[#62D9FF]' : 'opacity-70'}`} />
                    <span className="text-xs font-medium">{tmpl.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* App Name */}
          <div>
            <label className="block text-xs font-semibold text-[var(--husk-text-muted)] uppercase tracking-wider mb-1.5">
              2. App Name
            </label>
            <input
              type="text"
              value={appName}
              onChange={(e) => setAppName(e.target.value)}
              placeholder={currentTemplate.sampleName}
              className="w-full bg-[var(--husk-surface-2)] px-4 py-2.5 rounded-xl border border-[var(--husk-border)] text-[var(--husk-text)] placeholder-[var(--husk-text-muted)] outline-none focus:border-[#438BFF] text-sm transition-colors"
            />
          </div>

          {/* App Description / Features */}
          <div>
            <label className="block text-xs font-semibold text-[var(--husk-text-muted)] uppercase tracking-wider mb-1.5">
              3. Features &amp; Capabilities
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={currentTemplate.samplePrompt || 'Describe your app, design, and interactions in detail...'}
              rows={4}
              className="w-full bg-[var(--husk-surface-2)] px-4 py-2.5 rounded-xl border border-[var(--husk-border)] text-[var(--husk-text)] placeholder-[var(--husk-text-muted)] outline-none focus:border-[#438BFF] text-xs leading-relaxed transition-colors resize-none"
            />
          </div>

          {/* Action Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[var(--husk-border)]">
            <span className="text-[11px] text-[#2563EB] dark:text-[#62D9FF] font-semibold">
              Powered by HUSKGENIX · RIO 9.0
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-xs husk-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl husk-btn-primary text-xs"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Build &amp; Launch App</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
