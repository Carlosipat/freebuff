import { useState } from 'react';
import { useApp } from '@/context/AppContext';


const INTEREST_OPTIONS = [
  'Technology',
  'Science',
  'Art & Design',
  'Music',
  'Writing',
  'Programming',
  'Business',
  'Education',
  'Health & Fitness',
  'Gaming',
  'Movies & TV',
  'Sports',
  'Travel',
  'Food & Cooking',
  'Photography',
  'Finance',
];

export function OnboardingModal() {
  const { state, actions } = useApp();
  const [step, setStep] = useState(0);
  const [displayName, setDisplayName] = useState(state.settings.displayName !== 'Guest' ? state.settings.displayName : '');
  const [birthdate, setBirthdate] = useState(state.settings.birthdate || '');
  const [selectedInterests, setSelectedInterests] = useState<string[]>(state.settings.interests || []);
  const [saving, setSaving] = useState(false);

  const totalSteps = 3;

  function toggleInterest(interest: string) {
    setSelectedInterests((prev) =>
      prev.includes(interest)
        ? prev.filter((i) => i !== interest)
        : [...prev, interest]
    );
  }

  function handleSkip() {
    setSelectedInterests([]);
    handleFinish();
  }

  async function handleFinish() {
    setSaving(true);
    try {
      await actions.completeOnboarding({
        displayName: displayName.trim() || 'User',
        birthdate: birthdate || undefined,
        interests: selectedInterests.length > 0 ? selectedInterests : undefined,
      });
    } catch (e) {
      console.error('Onboarding failed:', e);
      setSaving(false);
    }
  }

  function handleNext() {
    if (step === 0) {
      if (!displayName.trim()) return;
    }
    setStep((s) => Math.min(s + 1, totalSteps - 1));
  }

  function handleBack() {
    setStep((s) => Math.max(s - 1, 0));
  }

  const initials = (displayName || '?').charAt(0).toUpperCase();

  return (
    <div className="fixed inset-0 bg-black/50 z-[9999] flex items-center justify-center backdrop-blur-sm">
      <div
        className="bg-bg-2 border border-border2 rounded-[16px] p-8"
        style={{ width: 'min(440px, 92vw)' }}
      >
        {/* Progress dots */}
        <div className="flex items-center justify-center gap-2 mb-6">
          {Array.from({ length: totalSteps }).map((_, i) => (
            <div
              key={i}
              className={`h-1.5 rounded-full transition-all duration-300 ${
                i === step
                  ? 'w-8 bg-accent'
                  : i < step
                  ? 'w-2 bg-accent/50'
                  : 'w-2 bg-bg-4'
              }`}
            />
          ))}
        </div>

        {/* Step 0: Display Name */}
        {step === 0 && (
          <div className="animate-fadeIn">
            <div className="text-center mb-6">
              <div className="text-[22px] font-bold tracking-tight mb-1">
                Welcome to Retrai
              </div>
              <div className="text-[13px] text-text3">
                Let's get to know you a little
              </div>
            </div>

            <div className="flex flex-col items-center gap-4">
              <div className="w-16 h-16 rounded-full bg-accent flex items-center justify-center font-bold text-[24px] text-white">
                {initials}
              </div>

              <div className="w-full">
                <div className="text-[12px] font-semibold text-text3 uppercase tracking-[0.05em] mb-1.5">
                  What should we call you?
                </div>
                <input
                  className="w-full bg-bg-3 border border-border rounded-[10px] px-3.5 py-2.5 text-[14px] text-text transition-colors focus:border-accent outline-none"
                  placeholder="Enter your display name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  autoFocus
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && displayName.trim()) handleNext();
                  }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Step 1: Birthdate */}
        {step === 1 && (
          <div className="animate-fadeIn">
            <div className="text-center mb-6">
              <div className="text-[22px] font-bold tracking-tight mb-1">
                When's your birthday?
              </div>
              <div className="text-[13px] text-text3">
                We'll send you something special 🎂
              </div>
            </div>

            <div className="w-full">
              <input
                type="date"
                className="w-full bg-bg-3 border border-border rounded-[10px] px-3.5 py-2.5 text-[14px] text-text transition-colors focus:border-accent outline-none"
                value={birthdate}
                onChange={(e) => setBirthdate(e.target.value)}
                autoFocus
              />
            </div>
          </div>
        )}

        {/* Step 2: Interests */}
        {step === 2 && (
          <div className="animate-fadeIn">
            <div className="text-center mb-5">
              <div className="text-[22px] font-bold tracking-tight mb-1">
                Pick your interests
              </div>
              <div className="text-[13px] text-text3">
                So Retrai can tailor responses for you
              </div>
            </div>

            <div className="flex flex-wrap gap-2 justify-center max-h-[280px] overflow-y-auto mb-4">
              {INTEREST_OPTIONS.map((interest) => (
                <button
                  key={interest}
                  className={`px-3.5 py-2 rounded-full text-[13px] font-medium border transition-all duration-150 ${
                    selectedInterests.includes(interest)
                      ? 'bg-accent-bg border-accent text-accent'
                      : 'bg-bg-3 border-border text-text3 hover:border-border2 hover:text-text2'
                  }`}
                  onClick={() => toggleInterest(interest)}
                >
                  {interest}
                  {selectedInterests.includes(interest) && (
                    <span className="ml-1.5 text-accent">✓</span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Navigation Buttons */}
        <div className="flex items-center justify-between mt-6 pt-4 border-t border-border">
          {step > 0 ? (
            <button
              className="px-4 py-2 rounded-[8px] text-[13px] text-text3 border border-border hover:bg-bg-3 hover:text-text2 transition-all"
              onClick={handleBack}
              disabled={saving}
            >
              Back
            </button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            {step === totalSteps - 1 && (
              <button
                className="px-4 py-2 rounded-[8px] text-[13px] text-text3 border border-border hover:bg-bg-3 hover:text-text2 transition-all"
                onClick={handleSkip}
                disabled={saving}
              >
                Skip
              </button>
            )}

            {step === totalSteps - 1 ? (
              <button
                className="px-5 py-2 rounded-[8px] text-[13px] font-semibold bg-accent text-white hover:opacity-85 transition-all disabled:opacity-50"
                onClick={handleFinish}
                disabled={saving}
              >
                {saving ? 'Saving…' : selectedInterests.length > 0 ? 'Done' : 'Skip & Finish'}
              </button>
            ) : (
              <button
                className="px-5 py-2 rounded-[8px] text-[13px] font-semibold bg-accent text-white hover:opacity-85 transition-all disabled:opacity-50"
                onClick={handleNext}
                disabled={step === 0 && !displayName.trim()}
              >
                Continue
              </button>
            )}
          </div>
        </div>

        {/* Skip step indicator for birthdate */}
        {step === 1 && (
          <div className="text-center mt-3">
            <button
              className="text-[12px] text-text3 hover:text-text2 transition-colors"
              onClick={() => setStep(2)}
            >
              Skip birthday → pick interests
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
