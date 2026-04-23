import { Link } from 'react-router';
import { Globe, Zap, Twitter, MessageSquare, ExternalLink, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { Button } from '~/components/ui/button';
import { OnboardingModal } from '~/components/auth/onboarding-modal';

export function Footer() {
    const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);

    return (
        <>
            <footer className="w-full bg-[#0a0b0f] border-t border-border/30 relative overflow-hidden">
                {/* Subtle Gradient Glow */}
                <div className="absolute top-0 left-1/2 -translate-x-1/2 w-full h-[1px] bg-gradient-to-r from-transparent via-surge-purple/50 to-transparent shadow-[0_0_20px_rgba(124,58,237,0.3)]" />

                <div className="container max-w-screen-xl mx-auto px-4 md:px-6 lg:px-8 py-20 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-16 lg:gap-12">

                    {/* Column 1: Brand & Vision */}
                    <div className="space-y-8">
                        <Link to="/" className="flex items-center gap-2 group w-fit">

                            <div className="relative flex items-center justify-center w-10 h-10 rounded-xl overflow-hidden shadow-lg shadow-surge-purple/10 transition-transform group-hover:scale-105">
                                <img
                                    src="/blindspotlight.png"
                                    alt="Blindspot Logo"
                                    className="w-full h-full object-cover"
                                />
                                <div className="absolute inset-0 rounded-xl animate-pulse-slow bg-surge-purple/5 blur-sm" />
                            </div>

                            <span className="text-[24px] font-bold tracking-tight text-foreground">
                                Blindspot
                            </span>
                        </Link>

                        <p className="text-muted-foreground leading-relaxed text-[15px] font-medium max-w-[320px]">
                            The world&apos;s most liquid decentralized prediction market. Built for the modern trader seeking high-fidelity data and peerless execution.
                        </p>

                        <div className="flex items-center gap-4">
                            {[
                                { icon: Twitter, href: "#" },
                                { icon: MessageSquare, href: "#" },
                                { icon: Globe, href: "#" }
                            ].map((social, i) => (
                                <a
                                    key={i}
                                    href={social.href}
                                    className="w-11 h-11 rounded-xl bg-[#16171d] border border-border/40 flex items-center justify-center text-muted-foreground hover:bg-surge-purple/10 hover:text-surge-purple hover:border-surge-purple/30 transition-all duration-300"
                                >
                                    <social.icon size={20} />
                                </a>
                            ))}
                        </div>
                    </div>

                    {/* Column 2: Ecosystem */}
                    <div className="space-y-8">
                        <h3 className="text-foreground font-black text-[13px] uppercase tracking-[0.2em]">Platform</h3>
                        <ul className="space-y-4">
                            {[
                                { label: "Markets", to: "/" },
                                { label: "Portfolio", to: "/portfolio" },
                                { label: "Leaderboard", to: "#" },
                                { label: "Token Bridge", to: "#" }
                            ].map((link, i) => (
                                <li key={i}>
                                    <Link to={link.to} className="text-muted-foreground hover:text-surge-blue transition-colors text-[14px] font-bold flex items-center gap-2 group">
                                        <div className="w-1.5 h-1.5 rounded-full bg-surge-blue/0 group-hover:bg-surge-blue transition-all" />
                                        {link.label}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </div>

                    {/* Column 3: Support */}
                    <div className="space-y-8">
                        <h3 className="text-foreground font-black text-[13px] uppercase tracking-[0.2em]">Support</h3>
                        <ul className="space-y-4">
                            <li>
                                <button
                                    onClick={() => setIsOnboardingOpen(true)}
                                    className="text-muted-foreground hover:text-surge-green transition-colors text-[14px] font-bold flex items-center gap-2 group"
                                >
                                    <div className="w-1.5 h-1.5 rounded-full bg-surge-green/0 group-hover:bg-surge-green transition-all" />
                                    How it works
                                </button>
                            </li>
                            {[
                                { label: "Help Center", to: "#" },
                                { label: "Trading Rules", to: "#" },
                                { label: "Terms of Service", to: "#" }
                            ].map((link, i) => (
                                <li key={i}>
                                    <Link to={link.to} className="text-muted-foreground hover:text-foreground transition-colors text-[14px] font-bold flex items-center gap-2 group">
                                        <div className="w-1.5 h-1.5 rounded-full bg-border/0 group-hover:bg-border transition-all" />
                                        {link.label}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </div>

                    {/* Column 4: Newsletter/Updates */}
                    <div className="space-y-8">
                        <h3 className="text-foreground font-black text-[13px] uppercase tracking-[0.2em]">Live Status</h3>
                        <div className="p-6 rounded-2xl bg-[#16171d] border border-border/40 space-y-4 shadow-inner">
                            <div className="flex items-center justify-between">
                                <span className="text-[12px] font-bold text-muted-foreground uppercase tracking-wider">Network</span>
                                <div className="flex items-center gap-2 text-surge-green">
                                    <div className="w-2 h-2 rounded-full bg-surge-green animate-pulse" />
                                    <span className="text-[12px] font-black">STABLE</span>
                                </div>
                            </div>
                            <div className="h-[1px] bg-border/20" />
                            <div className="flex items-center justify-between">
                                <span className="text-[12px] font-bold text-muted-foreground uppercase tracking-wider">Latency</span>
                                <span className="text-[12px] font-black text-foreground">12ms</span>
                            </div>
                            <Button className="w-full bg-surge-blue/10 border border-surge-blue/30 text-surge-blue hover:bg-surge-blue/20 font-bold text-[12px] h-9 rounded-xl">
                                VIEW INFRASTRUCTURE
                            </Button>
                        </div>
                    </div>

                </div>

                {/* Bottom Bar */}
                <div className="border-t border-border/30 bg-[#07080b]">
                    <div className="container max-w-screen-xl mx-auto px-4 md:px-6 lg:px-8 py-8 flex flex-col md:flex-row items-center justify-between gap-6 text-[12px] font-bold text-muted-foreground/60">
                        <div className="flex items-center gap-4">
                            <span>© 2025 SURGE PROTOCOL LLC.</span>
                            <div className="w-1 h-1 rounded-full bg-border/40" />
                            <span className="flex items-center gap-1.5 hover:text-foreground transition-colors cursor-pointer">
                                <ShieldCheck className="w-4 h-4 text-surge-purple" /> AUDITED BY TRAIL OF BITS
                            </span>
                        </div>
                        <div className="flex items-center gap-6">
                            <button className="hover:text-foreground transition-colors uppercase tracking-widest flex items-center gap-1.5">
                                English <Globe className="w-3.5 h-3.5" />
                            </button>
                            <span className="text-[10px] bg-white/5 px-2 py-1 rounded-md border border-white/5">v2.8.4 Stable</span>
                        </div>
                    </div>
                </div>
            </footer>
            <OnboardingModal
                isOpen={isOnboardingOpen}
                onClose={() => setIsOnboardingOpen(false)}
                onComplete={() => setIsOnboardingOpen(false)}
            />
        </>
    );
}

