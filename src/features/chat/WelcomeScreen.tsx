import { useApp } from '@/context/AppContext';

interface WelcomeScreenProps {
  onPromptClick: (prompt: string) => void;
}

function IconSparkles() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} style={{ color: 'var(--accent)' }}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09Z" />
    </svg>
  );
}

function IconCode() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} style={{ color: 'var(--accent)' }}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M17.25 6.75 22.5 12l-5.25 5.25m-10.5 0L1.5 12l5.25-5.25m7.5-3-4.5 16.5" />
    </svg>
  );
}

function IconDocument() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} style={{ color: 'var(--accent)' }}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
    </svg>
  );
}

function IconBulb() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} style={{ color: 'var(--accent)' }}>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 18v-5.25m0 0a6.01 6.01 0 0 0 1.5-.189m-1.5.189a6.01 6.01 0 0 1-1.5-.189m3.75 7.478a12.06 12.06 0 0 1-4.5 0m3.75 2.383a14.406 14.406 0 0 1-3 0M14.25 18v-.192c0-.983.658-1.823 1.508-2.316a7.5 7.5 0 1 0-7.517 0c.85.493 1.509 1.333 1.509 2.316V18" />
    </svg>
  );
}

interface PromptCard {
  icon: React.ReactNode;
  title: string;
  desc: string;
  prompt: string;
}

function AnimatedGradientBg() {
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
      {/* Animated gradient orbs */}
      <div
        className="absolute -top-32 -right-32 w-96 h-96 rounded-full opacity-[0.04]"
        style={{
          background: 'radial-gradient(circle, var(--accent) 0%, transparent 70%)',
          animation: 'float 8s ease-in-out infinite',
        }}
      />
      <div
        className="absolute -bottom-48 -left-48 w-[500px] h-[500px] rounded-full opacity-[0.03]"
        style={{
          background: 'radial-gradient(circle, #f59e0b 0%, transparent 70%)',
          animation: 'float 10s ease-in-out infinite reverse',
        }}
      />
      <div
        className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[600px] rounded-full opacity-[0.015]"
        style={{
          background: 'radial-gradient(circle, var(--accent) 0%, transparent 60%)',
          animation: 'float 12s ease-in-out infinite',
          animationDelay: '-4s',
        }}
      />
      {/* Subtle grid pattern overlay */}
      <div
        className="absolute inset-0 opacity-[0.02]"
        style={{
          backgroundImage: `linear-gradient(var(--border) 1px, transparent 1px), linear-gradient(90deg, var(--border) 1px, transparent 1px)`,
          backgroundSize: '60px 60px',
        }}
      />
    </div>
  );
}

export function WelcomeScreen({ onPromptClick }: WelcomeScreenProps) {
  const { state } = useApp();
  const displayName = state.settings.displayName || state.settings.nickname || 'there';
  const prompts: PromptCard[] = [
    {
      icon: <IconSparkles />,
      title: 'Explain concepts',
      desc: 'Break down complex topics into clear, simple explanations',
      prompt: 'Explain how neural networks work with a simple analogy',
    },
    {
      icon: <IconCode />,
      title: 'Write code',
      desc: 'Generate, debug, or explain code in any language',
      prompt: 'Write a Python script that reads a CSV file and outputs a summary',
    },
    {
      icon: <IconDocument />,
      title: 'Summarize',
      desc: 'Condense long documents or compare ideas clearly',
      prompt: 'Summarize the key differences between REST and GraphQL APIs',
    },
    {
      icon: <IconBulb />,
      title: 'Brainstorm',
      desc: 'Generate ideas, names, or creative directions',
      prompt: 'Help me brainstorm names for a tech startup that focuses on AI productivity',
    },
  ];

  return (
    <div className="flex-1 flex flex-col items-center justify-center px-6 py-10 overflow-y-auto relative">
      {/* Animated background */}
      <AnimatedGradientBg />

      <div
        className="animate-fadeInUp text-[26px] font-bold text-text tracking-tight mb-1.5 text-center relative"
        style={{ animationDelay: '0ms' }}
      >
        <span className="gradient-text">Hi {displayName},</span> how can I help you today?
      </div>
      <div
        className="animate-fadeInUp text-[14px] text-text3 text-center mb-10 max-w-[400px] leading-relaxed relative"
        style={{ animationDelay: '160ms' }}
      >
        Your intelligent assistant — powered by Puter. Free credits every month.
      </div>

      <div className="grid grid-cols-2 gap-3 w-full max-w-[520px] relative">
        {prompts.map((item, i) => (
          <div
            key={i}
            className="card-hover bg-bg-2 border border-border rounded-[14px] p-4 cursor-pointer hover:bg-bg-3 hover:border-border2 text-left group"
            style={{
              animation: `fadeInUp 0.4s ease both`,
              animationDelay: `${260 + i * 100}ms`,
            }}
            onClick={() => onPromptClick(item.prompt)}
          >
            <div
              className="mb-2.5 w-9 h-9 rounded-[10px] flex items-center justify-center transition-all duration-200"
              style={{
                backgroundColor: 'var(--accent-bg)',
                border: '1px solid var(--border)',
              }}
            >
              <span className="transition-transform duration-200 group-hover:scale-110 group-hover:rotate-[-6deg]">
                {item.icon}
              </span>
            </div>
            <div className="text-[13px] font-semibold text-text mb-0.5 group-hover:text-accent transition-colors duration-150">{item.title}</div>
            <div className="text-[12px] text-text3 leading-relaxed">{item.desc}</div>
          </div>
        ))}
      </div>
    </div>
  );
}
