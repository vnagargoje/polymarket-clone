import { Link } from 'react-router';
import { Globe } from 'lucide-react';
import { useState } from 'react';
import { OnboardingModal } from '~/components/auth/onboarding-modal';

export function Footer() {
    const [isOnboardingOpen, setIsOnboardingOpen] = useState(false);
    return (
        <>
        <footer className="w-full bg-[#15191d] border-t border-white/10 mt-auto">
            {/* Top section: Columns */}
            <div className="container max-w-screen-xl mx-auto px-4 md:px-6 lg:px-8 py-[60px] pb-[30px] grid grid-cols-1 md:grid-cols-4 gap-12 md:gap-8 text-[14px]">

                {/* Column 1: Brand */}
                <div className="flex flex-col gap-6">
                    {/* Logo */}
                    <Link to="/" className="flex items-center gap-3 hover:opacity-90 transition-opacity w-fit">
                        <div className="flex items-center justify-center w-[36px] h-[36px] rounded-[10px] bg-blue-500 text-white font-bold text-xl leading-none">
                            S
                        </div>
                        <span className="text-[22px] font-black tracking-[0.02em] text-white uppercase">
                            SURGE
                        </span>
                    </Link>

                    <p className="text-[#8B93A5] leading-relaxed max-w-[280px]">
                        The world's most liquid<br />
                        decentralized prediction market.<br />
                        Built for the modern trader.
                    </p>

                    {/* Social Icons */}
                    <div className="flex items-center gap-3">
                        <a href="#" className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center text-[#8B93A5] hover:bg-white/10 hover:text-white transition-colors">
                            <Globe size={18} />
                        </a>
                        <a href="#" className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center text-[#8B93A5] hover:bg-white/10 hover:text-white transition-colors">
                            {/* X Twitter Logo */}
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.045 4.126H5.078z" />
                            </svg>
                        </a>
                        <a href="#" className="w-10 h-10 rounded-full bg-white/5 flex items-center justify-center text-[#8B93A5] hover:bg-white/10 hover:text-white transition-colors">
                            {/* Discord Logo */}
                            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                                <path d="M20.317 4.3698a19.7913 19.7913 0 00-4.8851-1.5152.0741.0741 0 00-.0785.0371c-.211.3753-.4447.8648-.6083 1.2495-1.8447-.2762-3.68-.2762-5.4868 0-.1636-.3933-.4058-.8742-.6177-1.2495a.077.077 0 00-.0785-.037 19.7363 19.7363 0 00-4.8852 1.515.0699.0699 0 00-.0321.0277C.5334 9.0458-.319 13.5799.0992 18.0578a.0824.0824 0 00.0312.0561c2.0528 1.5076 4.0413 2.4228 5.9929 3.0294a.0777.0777 0 00.0842-.0276c.4616-.6304.8731-1.2952 1.226-1.9942a.076.076 0 00-.0416-.1057c-.6528-.2476-1.2743-.5495-1.8722-.8923a.077.077 0 01-.0076-.1277c.1258-.0943.2517-.1923.3718-.2914a.0743.0743 0 01.0776-.0105c3.9278 1.7933 8.18 1.7933 12.0614 0a.0739.0739 0 01.0785.0095c.1202.099.246.1981.3728.2924a.077.077 0 01-.0066.1276 12.2986 12.2986 0 01-1.873.8914.0766.0766 0 00-.0407.1067c.3604.698.7719 1.3628 1.225 1.9932a.076.076 0 00.0842.0286c1.961-.6067 3.9495-1.5219 6.0023-3.0294a.077.077 0 00.0313-.0552c.5004-5.177-.8382-9.6739-3.5485-13.6604a.061.061 0 00-.0312-.0286zM8.02 15.3312c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9555-2.4189 2.157-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.9555 2.4189-2.1569 2.4189zm7.9748 0c-1.1825 0-2.1569-1.0857-2.1569-2.419 0-1.3332.9554-2.4189 2.1569-2.4189 1.2108 0 2.1757 1.0952 2.1568 2.419 0 1.3332-.946 2.4189-2.1568 2.4189Z" />
                            </svg>
                        </a>
                    </div>
                </div>

                {/* Column 2: Platform */}
                <div className="flex flex-col gap-6">
                    <h3 className="text-white font-bold text-[13px] uppercase tracking-widest">Platform</h3>
                    <ul className="flex flex-col gap-4">
                        <li>
                            <button 
                                onClick={() => setIsOnboardingOpen(true)}
                                className="text-[#8B93A5] hover:text-white transition-colors text-left"
                            >
                                How it works
                            </button>
                        </li>
                        <li><Link to="#" className="text-[#8B93A5] hover:text-white transition-colors">Trading Rules</Link></li>
                        <li><Link to="#" className="text-[#8B93A5] hover:text-white transition-colors">API Documentation</Link></li>
                        <li><Link to="#" className="text-[#8B93A5] hover:text-white transition-colors">Fee Schedule</Link></li>
                    </ul>
                </div>

                {/* Column 3: Governance */}
                <div className="flex flex-col gap-6">
                    <h3 className="text-white font-bold text-[13px] uppercase tracking-widest">Governance</h3>
                    <ul className="flex flex-col gap-4">
                        <li><Link to="#" className="text-[#8B93A5] hover:text-white transition-colors">About SURGE DAO</Link></li>
                        <li><Link to="#" className="text-[#8B93A5] hover:text-white transition-colors">Proposal Hub</Link></li>
                        <li><Link to="#" className="text-[#8B93A5] hover:text-white transition-colors">Vote</Link></li>
                        <li><Link to="#" className="text-[#8B93A5] hover:text-white transition-colors">Treasury</Link></li>
                    </ul>
                </div>

                {/* Column 4: Resources */}
                <div className="flex flex-col gap-6">
                    <h3 className="text-white font-bold text-[13px] uppercase tracking-widest">Resources</h3>
                    <ul className="flex flex-col gap-4">
                        <li><Link to="#" className="text-[#8B93A5] hover:text-white transition-colors">Blog</Link></li>
                        <li><Link to="#" className="text-[#8B93A5] hover:text-white transition-colors">Legal & Privacy</Link></li>
                        <li><Link to="#" className="text-[#8B93A5] hover:text-white transition-colors">Support Center</Link></li>
                        <li><Link to="#" className="text-[#8B93A5] hover:text-white transition-colors">Terms of Service</Link></li>
                    </ul>
                </div>

            </div>

            {/* Bottom Bar */}
            <div className="border-t border-white/10">
                <div className="container max-w-screen-xl mx-auto px-4 md:px-6 lg:px-8 py-6 flex flex-col md:flex-row items-center justify-between gap-4 text-[12px] font-medium text-[#8B93A5]">
                    <div>
                        © 2025 SURGE PROTOCOL. ALL RIGHTS RESERVED.
                    </div>
                    <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#10b981] shadow-[0_0_8px_rgba(16,185,129,0.5)]"></span>
                            <span className="text-[#10b981]">All Systems Operational</span>
                        </div>
                        <span className="opacity-70">v2.4.0-build.82</span>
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
