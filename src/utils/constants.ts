import { RioGem, UserProfile } from '../types';

export const DEFAULT_USER: UserProfile = {
  name: 'Husky',
  email: 'husky9.8008@gmail.com',
  avatarLetter: 'H',
  tier: 'Rio Ultra Supreme',
  roleTitle: 'Creator & Explorer',
  bio: 'Building apps, 3D worlds, and software inside HUSKGENIX.',
  location: 'Live Workspace',
  avatarColor: 'cobalt',
  preferredModel: 'rio-ultra',
};

export const RIO_GEMS: RioGem[] = [
  {
    id: 'rio-creator',
    name: 'Rio Supreme Creator',
    tagline: 'Build playable games, complete web apps, simulations & SVG art',
    icon: 'Sparkles',
    color: 'from-fuchsia-500 via-purple-600 to-indigo-600',
    persona: 'default',
    starterPrompts: [
      'Build a playable 3D GTA V Style Open-World City Car Driving Game with Three.js, sports car physics, drift smoke, and audio',
      'Build a high-graphics 3D Cyberpunk Neon Highway Racer with nitro boost, speed HUD, and procedural synth audio',
      'Create an interactive 3D Space Flight Simulator dogfight with asteroid fields, laser cannons, and shields',
      'Generate a full modern Kanban Board web app with drag-and-drop and local storage',
    ],
  },
  {
    id: 'rio-coder',
    name: 'Rio Coder',
    tagline: 'Code generation, debugging & system design',
    icon: 'Code2',
    color: 'from-blue-500 to-indigo-600',
    persona: 'coder',
    starterPrompts: [
      'Write a full TypeScript debounce and throttle hook with unit tests',
      'Explain how React 19 Server Components and Transitions work under the hood',
      'Debug this API rate limiter algorithm and optimize performance',
      'Create an SQL schema and indexing strategy for an e-commerce platform',
    ],
  },
  {
    id: 'rio-writer',
    name: 'Rio Creative Writer',
    tagline: 'Polished prose, storytelling & scriptwriting',
    icon: 'PenTool',
    color: 'from-purple-500 to-pink-600',
    persona: 'writer',
    starterPrompts: [
      'Write a captivating opening scene for a sci-fi mystery set in Neo-Tokyo',
      'Draft a pitch deck executive summary for an AI productivity tool called HUSKGENIX',
      'Refine this email into an empathetic yet persuasive negotiation letter',
      'Compose a thought-leadership article about the evolution of multimodal AI',
    ],
  },
  {
    id: 'rio-reasoner',
    name: 'Rio Deep Reasoner',
    tagline: 'Complex mathematics, logic puzzles & proofs',
    icon: 'Brain',
    color: 'from-amber-500 to-orange-600',
    persona: 'reasoner',
    starterPrompts: [
      'Solve the Monty Hall problem step-by-step and explain the probabilistic intuition',
      'Evaluate whether P = NP has any known polynomial approximations for subset sum',
      'Break down the game theory behind zero-knowledge proofs and zk-SNARKs',
      'Provide a formal mathematical proof that the square root of 2 is irrational',
    ],
  },
  {
    id: 'rio-analyst',
    name: 'Rio Data Analyst',
    tagline: 'Data interpretation, metrics & structured insights',
    icon: 'BarChart3',
    color: 'from-emerald-500 to-teal-600',
    persona: 'analyst',
    starterPrompts: [
      'Analyze the conversion funnel drop-off rates and propose growth experiments',
      'Create a Markdown comparison table between Vector Databases (Milvus, Pinecone, Qdrant, Chroma)',
      'Explain how to calculate customer lifetime value (LTV) with churn cohorts',
      'Structure a KPI dashboard layout for a SaaS platform',
    ],
  },
];

export const WELCOME_SUGGESTIONS = [
  {
    title: 'High-Graphics 3D Game (GTA V Style)',
    desc: 'Build a playable 3D Open World City Driving Game with Three.js, sports car physics, drift, and sound',
    category: 'Creative Studio · Games',
  },
  {
    title: '3D Neon Cyberpunk Racer',
    desc: 'Build a high-speed synthwave highway racer with neon lighting, particle exhaust, and nitro boost',
    category: 'Creative Studio · Games',
  },
  {
    title: 'Interactive Web App',
    desc: 'Create an interactive Financial Portfolio Dashboard with live charts & metrics',
    category: 'Creative Studio · Apps',
  },
  {
    title: 'Deep Engineering & Math',
    desc: 'Derive the mathematics of Transformer self-attention and implement it in TypeScript',
    category: 'RIO 9.0 ULTRA · Engineering',
  },
];

