/**
 * The "Coach Business Toolkit" series (Tool 1-5), sent by Paul for a staged
 * daily reveal from Mon 14 Dec. Single source of truth for both the
 * Premium Resources grid and the viewer route - add a new tool here and it
 * shows up everywhere automatically; flip `hidden` to release it.
 */
export interface PremiumTool {
  slug: string;
  toolNumber: number;
  title: string;
  description: string;
  filename: string; // served from public/resources/
  hidden: boolean;
}

export const PREMIUM_TOOLS: PremiumTool[] = [
  {
    slug: 'coaching-strategy-framework',
    toolNumber: 1,
    title: 'Coaching Strategy Framework',
    description: "Six parts that take you from who you serve to how you'll stay on course - your strategy on a page to download.",
    filename: 'coaching-strategy-framework.html',
    hidden: false,
  },
  {
    slug: 'business-comparison-exercise',
    toolNumber: 2,
    title: 'Business Comparison Exercise',
    description: 'Study a business you admire, sort what to take and what to leave, and walk away with one thing to start and one to stop.',
    filename: 'business-comparison-exercise.html',
    hidden: false,
  },
  {
    slug: 'coach-business-plan',
    toolNumber: 3,
    title: 'Coach Business Plan',
    description: 'Seven parts from your foundation to your finances, with the sums done for you - a finished business plan to download.',
    filename: 'coach-business-plan.html',
    hidden: false,
  },
  {
    slug: 'coach-business-model',
    toolNumber: 4,
    title: 'Coach Business Model',
    description: 'The money, worked through: what to charge, what it costs, and whether the maths adds up to the life you want.',
    filename: 'coach-business-model.html',
    hidden: false,
  },
  {
    slug: 'coaching-position-statement',
    toolNumber: 5,
    title: 'Coaching Position Statement',
    description: "Six questions to find why clients should choose you, your statement drafted for you, and an eight-point test to check it's working.",
    filename: 'coaching-position-statement.html',
    hidden: false,
  },
];
