import { ArrowRight, Cpu, Database, Lightbulb } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { HeroIllustration } from "@/components/HeroIllustration";
import type { PageId } from "@/types/api";

interface HomePageProps {
  onNavigate: (page: PageId) => void;
}

const STEPS = [
  {
    title: "Input\nSensor Data",
    icon: Database,
  },
  {
    title: "Predict\nFailure",
    icon: Cpu,
  },
  {
    title: "Get\nRecommendations",
    icon: Lightbulb,
  },
];

export function HomePage({ onNavigate }: HomePageProps) {
  return (
    <div className="space-y-6">
      {/* Hero Banner Card matching mockup */}
      <Card className="overflow-hidden rounded-2xl border-slate-200 bg-gradient-to-r from-white via-[#f7faff] to-[#dbeafe]/80 shadow-sm">
        <CardContent className="grid items-center gap-6 p-7 sm:p-10 md:grid-cols-12">
          <div className="space-y-4 md:col-span-7">
            <h1 className="text-3xl font-extrabold leading-tight tracking-tight text-[#0d2d62] sm:text-4xl">
              AI-Based
              <br />
              Predictive Maintenance
            </h1>
            <p className="max-w-md text-base leading-relaxed text-slate-600">
              Detect machine failures early and get AI-powered maintenance recommendations.
            </p>
            <div className="pt-1">
              <Button
                size="lg"
                onClick={() => onNavigate("predict")}
                className="rounded-xl bg-[#1a73e8] px-6 text-sm font-semibold shadow-md shadow-blue-500/25 hover:bg-[#1562c8]"
              >
                Get Started
                <ArrowRight className="h-4 w-4" />
              </Button>
            </div>
          </div>

          <div className="h-48 sm:h-56 md:col-span-5">
            <HeroIllustration />
          </div>
        </CardContent>
      </Card>

      {/* How It Works? Card matching mockup */}
      <Card className="rounded-2xl border-slate-200 bg-white shadow-sm">
        <CardContent className="p-6 sm:p-8">
          <h2 className="mb-5 text-lg font-bold text-[#0d2d62]">How It Works?</h2>
          <div className="rounded-2xl bg-[#f3f7fd] px-6 py-8">
            <div className="flex flex-col items-center justify-around gap-6 sm:flex-row">
              {STEPS.map((step, idx) => {
                const Icon = step.icon;
                return (
                  <div key={step.title} className="flex items-center gap-6 sm:gap-10">
                    <div className="flex flex-col items-center text-center">
                      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white text-[#1a73e8] shadow-sm ring-1 ring-blue-100">
                        <Icon className="h-8 w-8" />
                      </div>
                      <p className="mt-3 whitespace-pre-line text-sm font-semibold leading-snug text-slate-800">
                        {step.title}
                      </p>
                    </div>

                    {idx < STEPS.length - 1 && (
                      <ArrowRight className="hidden h-6 w-6 text-[#1a73e8]/70 sm:block" />
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
