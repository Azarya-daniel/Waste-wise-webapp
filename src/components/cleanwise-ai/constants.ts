import type { WiseAiDepth } from '../../types';

export const CLEANWISE_TAGLINE = 'Smarter Thinking. Cleaner Living.';

export const CLEANWISE_WELCOME_MESSAGE =
  "Hello! I'm CLEANWISE AI, your environmental science companion. I can help you explore waste science, understand environmental challenges, and discover practical solutions. What would you like to learn today?";

export const SUGGESTED_PROMPTS: ReadonlyArray<{
  label: string;
  prompt: string;
}> = [
  {
    label: 'Composting & food waste',
    prompt:
      'Why are fruit peels and coffee grounds compostable while cooked oily food requires extra care?',
  },
  {
    label: 'Wastewater treatment stages',
    prompt:
      'How does municipal wastewater and sewage treatment work step by step from screening to discharge?',
  },
  {
    label: 'Landfill methane chemistry',
    prompt:
      'What happens to organic waste buried inside an anaerobic landfill versus aerobic composting?',
  },
  {
    label: 'Polymer identification',
    prompt:
      'How can I distinguish #1 PET, #2 HDPE, and #5 PP plastics accurately and how do their recycling streams differ?',
  },
  {
    label: 'Microplastics & ecosystems',
    prompt:
      'How do microplastics enter rivers and oceans, and what impacts do they have on aquatic food webs?',
  },
];

export const DEPTH_OPTIONS: ReadonlyArray<{
  id: WiseAiDepth;
  label: string;
  hint: string;
}> = [
  {
    id: 'foundational',
    label: 'Foundational',
    hint: 'Clear everyday explanations & practical takeaways',
  },
  {
    id: 'academic',
    label: 'Academic',
    hint: 'Structured mechanisms & environmental trade-offs',
  },
  {
    id: 'technical',
    label: 'Technical',
    hint: 'Chemistry, unit operations, C:N & BOD/COD rigor',
  },
];
