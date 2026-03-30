'use client';

import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Button } from '~/components/ui/button';
import { X, ChevronLeft, Mail, ShieldCheck } from 'lucide-react';
import { useStore } from '~/stores/useStore';
import { useConnect, useAccount } from 'wagmi';

interface LoginModalProps {
    isOpen: boolean;
    onClose: () => void;
}

type Screen = 'welcome' | 'magic' | 'success' | 'cancelled';

export function LoginModal({ isOpen, onClose }: LoginModalProps) {
    const [screen, setScreen] = useState<Screen>('welcome');
    const [email, setEmail] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const login = useStore((state) => state.login);
    const { connect, connectors } = useConnect();
    const { isConnected } = useAccount();

    useEffect(() => {
        if (isConnected && isOpen) {
            onClose();
        }
    }, [isConnected, isOpen, onClose]);

    useEffect(() => {
        if (!isOpen) {
            setScreen('welcome');
            setEmail('');
            setIsLoading(false);
        }
    }, [isOpen]);

    const handleContinue = async () => {
        if (!email) return;
        setIsLoading(true);

        // Simulate a delay for "Magic" link request
        await new Promise((resolve) => setTimeout(resolve, 1500));

        if (email === 'vaibhavprof111@gmail.com') {
            setScreen('magic');
            setIsLoading(false);

            setTimeout(() => {
                setScreen('success');
                setTimeout(() => {
                    login(email);
                    onClose();
                }, 1500);
            }, 3000);
        } else {
            setIsLoading(false);
            setScreen('cancelled');
        }
    };

    return (
        <AnimatePresence>
            {isOpen && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
                    {/* Background Overlay */}
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 bg-[#000000]/70 backdrop-blur-[4px]"
                        onClick={onClose}
                    />

                    {/* Modal Card */}
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95, y: 10 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.95, y: 10 }}
                        transition={{ duration: 0.2, ease: 'easeOut' }}
                        className="bg-[#121418] border border-[#2a2d35] rounded-[24px] w-full max-w-[420px] shadow-2xl relative overflow-hidden flex flex-col"
                    >
                        <AnimatePresence mode="wait">
                            {screen === 'welcome' && (
                                <motion.div
                                    key="welcome"
                                    initial={{ opacity: 0, x: 20 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    exit={{ opacity: 0, x: -20 }}
                                    className="p-8 pt-10"
                                >
                                    <button
                                        onClick={onClose}
                                        className="absolute top-6 right-6 text-[#94a3b8] hover:text-white transition-colors"
                                    >
                                        <X size={20} />
                                    </button>

                                    <h2 className="text-[24px] font-black text-white text-center mb-8 tracking-tight">
                                        Welcome to Polymarket
                                    </h2>

                                    <Button
                                        className="w-full bg-[#0e83ff] hover:bg-[#0c70df] text-white font-bold h-[52px] rounded-[12px] text-[16px] mb-6 flex items-center justify-center gap-3"
                                    >
                                        <div className="w-5 h-5 bg-white rounded-full flex items-center justify-center">
                                            <span className="text-[#0e83ff] text-[14px] font-black">G</span>
                                        </div>
                                        Continue with Google
                                    </Button>

                                    <div className="flex items-center gap-4 mb-6">
                                        <div className="flex-1 h-[1px] bg-[#2a2d35]" />
                                        <span className="text-[#94a3b8] text-[12px] font-bold uppercase tracking-widest">OR</span>
                                        <div className="flex-1 h-[1px] bg-[#2a2d35]" />
                                    </div>

                                    <div className="relative mb-8">
                                        <input
                                            type="email"
                                            placeholder="Email address"
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            className="w-full bg-[#1c1f26] border border-[#2a2d35] rounded-[12px] h-[52px] px-4 text-white placeholder-[#5a5f6c] outline-none focus:border-[#0e83ff] transition-colors pr-24"
                                            onKeyDown={(e) => e.key === 'Enter' && handleContinue()}
                                        />
                                        <button
                                            onClick={handleContinue}
                                            disabled={isLoading || !email}
                                            className="absolute right-2 top-2 bottom-2 bg-[#0e83ff]/10 hover:bg-[#0e83ff]/20 text-[#0e83ff] font-bold px-4 rounded-[8px] transition-colors disabled:opacity-50 text-[14px]"
                                        >
                                            {isLoading ? '...' : 'Continue'}
                                        </button>
                                    </div>

                                    <div className="grid grid-cols-4 gap-3 mb-8">
                                        {[
                                            { id: 'metamask', icon: 'https://upload.wikimedia.org/wikipedia/commons/3/36/MetaMask_Fox.svg' },
                                        ].map((wallet) => (
                                            <button
                                                key={wallet.id}
                                                onClick={() => {
                                                    const mmConnector = connectors.find(c => 
                                                        c.id.toLowerCase().includes('metamask') || 
                                                        c.name.toLowerCase().includes('metamask')
                                                    );
                                                    if (mmConnector) {
                                                        connect({ connector: mmConnector });
                                                    } else {
                                                        const injectedConnector = connectors.find(c => c.id === 'injected');
                                                        if (injectedConnector) {
                                                            connect({ connector: injectedConnector });
                                                        }
                                                    }
                                                }}
                                                className="bg-[#1c1f26] hover:bg-[#252a35] border border-[#2a2d35] rounded-[12px] h-[64px] flex items-center justify-center transition-colors"
                                            >
                                                <img src={wallet.icon} alt={wallet.id} className="w-8 h-8 object-contain" />
                                            </button>
                                        ))}
                                    </div>

                                    <div className="flex items-center justify-center gap-2 text-[#5a5f6c] text-[13px] font-medium">
                                        <span className="cursor-pointer hover:text-[#94a3b8]">Terms</span>
                                        <span>•</span>
                                        <span className="cursor-pointer hover:text-[#94a3b8]">Privacy</span>
                                    </div>
                                </motion.div>
                            )}

                            {screen === 'magic' && (
                                <motion.div
                                    key="magic"
                                    initial={{ opacity: 0, x: 20 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    exit={{ opacity: 0, x: -20 }}
                                    className="p-8 pt-6 flex flex-col items-center min-h-[460px]"
                                >
                                    <button
                                        onClick={() => setScreen('welcome')}
                                        className="absolute top-6 left-6 text-[#94a3b8] hover:text-white transition-colors"
                                    >
                                        <ChevronLeft size={24} />
                                    </button>

                                    <h2 className="text-[18px] font-black text-white text-center mb-16 uppercase tracking-widest mt-2">
                                        Magic
                                    </h2>

                                    <div className="relative mb-12">
                                        <div className="w-[100px] h-[100px] bg-[#1c1f26] rounded-[24px] flex items-center justify-center relative overflow-hidden ring-1 ring-[#2a2d35]">
                                            <motion.div
                                                animate={{
                                                    rotate: 360,
                                                    scale: [1, 1.05, 1]
                                                }}
                                                transition={{
                                                    rotate: { duration: 4, repeat: Infinity, ease: "linear" },
                                                    scale: { duration: 2, repeat: Infinity, ease: "easeInOut" }
                                                }}
                                                className="absolute inset-0 border-2 border-transparent border-t-[#8b5cf6] border-r-[#8b5cf6]/30 rounded-full m-1"
                                            />
                                            <div className="w-12 h-12 bg-[#8b5cf6] rounded-xl flex items-center justify-center rotate-45">
                                                <div className="rotate-[-45deg]">
                                                    <Mail className="text-white w-6 h-6" />
                                                </div>
                                            </div>
                                        </div>
                                        <div className="absolute -bottom-2 -right-2 bg-[#1c1f26] p-1.5 rounded-full ring-2 ring-[#121418]">
                                            <div className="bg-[#5a5f6c] p-1 rounded-full">
                                                <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                                                </svg>
                                            </div>
                                        </div>
                                    </div>

                                    <h3 className="text-[22px] font-black text-white mb-3 tracking-tight">
                                        Requesting Code
                                    </h3>
                                    <p className="text-[#94a3b8] text-center text-[15px] max-w-[280px] leading-relaxed">
                                        Enter this code into the email you just received
                                    </p>
                                </motion.div>
                            )}

                            {screen === 'success' && (
                                <motion.div
                                    key="success"
                                    initial={{ opacity: 0, scale: 0.9 }}
                                    animate={{ opacity: 1, scale: 1 }}
                                    className="p-8 py-16 flex flex-col items-center justify-center min-h-[460px]"
                                >
                                    <div className="w-20 h-20 bg-[#22c55e]/10 rounded-full flex items-center justify-center mb-6">
                                        <ShieldCheck className="text-[#22c55e] w-10 h-10" />
                                    </div>
                                    <h2 className="text-[24px] font-black text-white text-center mb-2">
                                        Welcome Back!
                                    </h2>
                                    <p className="text-[#94a3b8] text-center mb-8">
                                        Successfully logged in as {email}
                                    </p>
                                    <div className="w-full h-1 bg-[#1c1f26] rounded-full overflow-hidden">
                                        <motion.div
                                            initial={{ width: 0 }}
                                            animate={{ width: "100%" }}
                                            transition={{ duration: 1.5 }}
                                            className="h-full bg-[#22c55e]"
                                        />
                                    </div>
                                </motion.div>
                            )}
                            {screen === 'cancelled' && (
                                <motion.div
                                    key="cancelled"
                                    initial={{ opacity: 0, x: 20 }}
                                    animate={{ opacity: 1, x: 0 }}
                                    exit={{ opacity: 0, x: -20 }}
                                    className="p-8 pt-6 flex flex-col items-center min-h-[460px]"
                                >
                                    <button
                                        onClick={() => setScreen('welcome')}
                                        className="absolute top-6 left-6 text-[#94a3b8] hover:text-white transition-colors"
                                    >
                                        <ChevronLeft size={24} />
                                    </button>

                                    <h2 className="text-[18px] font-black text-white text-center mb-16 uppercase tracking-widest mt-2 px-10 relative">
                                        Magic
                                        <span className="absolute left-[5.4rem] top-0 bottom-0 w-[1.5px] bg-white animate-pulse" />
                                    </h2>

                                    <div className="relative mb-12">
                                        <div className="w-[100px] h-[100px] bg-[#1c1f26] rounded-[24px] flex items-center justify-center relative overflow-hidden ring-1 ring-[#2a2d35]">
                                            <div className="w-12 h-12 bg-[#8b5cf6] rounded-xl flex items-center justify-center rotate-45">
                                                <div className="rotate-[-45deg]">
                                                    <Mail className="text-white w-6 h-6" />
                                                </div>
                                            </div>
                                        </div>
                                        <div className="absolute -bottom-2 -right-2 bg-[#1c1f26] p-1.5 rounded-full ring-2 ring-[#121418]">
                                            <div className="bg-[#5a5f6c] p-1 rounded-full">
                                                <svg className="w-3 h-3 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
                                                </svg>
                                            </div>
                                        </div>
                                    </div>

                                    <h3 className="text-[22px] font-black text-[#ef4444] mb-3 tracking-tight">
                                        Request Cancelled
                                    </h3>
                                    <p className="text-[#94a3b8] text-center text-[15px] max-w-[280px] leading-relaxed">
                                        You cancelled the request. Please try again.
                                    </p>
                                </motion.div>
                            )}
                        </AnimatePresence>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    );
}
