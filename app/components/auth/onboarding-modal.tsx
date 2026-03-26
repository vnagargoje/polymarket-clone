'use client';

import React, { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Button } from '~/components/ui/button';

interface OnboardingModalProps {
    isOpen: boolean;
    onClose: () => void;
    onComplete: () => void;
}

const stepContent = [
    {
        title: "1. Pick a Polymarket",
        description: "Buy 'Yes' or 'No' shares depending on your prediction. Odds shift in real time as other traders get in on the action."
    },
    {
        title: "2. Place a Trade",
        description: "Fund your account with crypto, debit card, or bank transfer—then you're ready to trade."
    },
    {
        title: "3. Redeem",
        description: "Sell your 'Yes' or 'No' shares at any time, or wait until the market ends to redeem winning shares for $1 each. Create an account and place your first trade in minutes."
    }
];

export function OnboardingModal({ isOpen, onClose, onComplete }: OnboardingModalProps) {
    const [step, setStep] = useState(1);

    useEffect(() => {
        if (isOpen) {
            setStep(1);
        }
    }, [isOpen]);

    const handleNext = () => {
        if (step < 3) {
            setStep(step + 1);
        } else {
            onComplete();
        }
    };

    return (
        <AnimatePresence>
            {isOpen && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center pointer-events-none p-4">
                    {/* Background Overlay */}
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 bg-[#000000]/60 backdrop-blur-[2px] pointer-events-auto"
                        onClick={onClose}
                    />

                    {/* Modal Card */}
                    <motion.div
                        key={step} // Using step as key forces a fresh initial render for content jump, or we can just animate inner content
                        initial={{ opacity: 0, scale: 0.96, y: 10 }}
                        animate={{ opacity: 1, scale: 1, y: 0 }}
                        exit={{ opacity: 0, scale: 0.96, y: 10 }}
                        transition={{ duration: 0.2, ease: 'easeOut' }}
                        className="bg-[#181a20] border border-[#2a2d35] rounded-[24px] w-full max-w-[420px] shadow-2xl relative pointer-events-auto overflow-hidden flex flex-col pt-8 pb-6 px-6"
                    >
                        {/* Custom Illustrations per step */}
                        <div className="h-[200px] w-full relative mb-6">

                            <AnimatePresence mode="wait">
                                {step === 1 && (
                                    <motion.div
                                        key="step1"
                                        initial={{ opacity: 0, x: -20 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        exit={{ opacity: 0, x: 20 }}
                                        transition={{ duration: 0.2 }}
                                        className="absolute inset-0 flex items-center justify-center"
                                    >
                                        <div className="absolute inset-0 bg-gradient-to-b from-[#181a20]/0 to-[#181a20] z-10 pointer-events-none" />
                                        <div className="w-[280px] bg-white rounded-xl shadow-[0_10px_40px_rgba(0,0,0,0.5)] p-5 relative z-0 transform rotate-[-2deg]">
                                            <div className="text-black font-extrabold text-[16px] mb-6 pr-14 leading-snug">Will there be a US recession this year?</div>
                                            <div className="absolute top-4 right-4 w-12 h-12 border-[5px] border-[#e2e8f0] rounded-full flex items-center justify-center">
                                                {/* Semi-circle for 50% */}
                                                <div className="absolute inset-0 rounded-full border-[5px] border-[#22c55e] border-r-transparent border-b-transparent transform rotate-45" />
                                                <span className="text-[11px] text-[#22c55e] font-black tracking-tight">50%</span>
                                            </div>
                                            <div className="flex gap-3">
                                                <div className="flex-1 bg-[#22c55e] text-white font-bold py-2.5 rounded-lg text-center shadow-[0_4px_0_#16a34a]">Yes</div>
                                                <div className="flex-1 bg-[#cbd5e1] text-[#64748b] font-bold py-2.5 rounded-lg text-center shadow-[0_4px_0_#94a3b8]">No</div>
                                            </div>
                                        </div>
                                    </motion.div>
                                )}

                                {step === 2 && (
                                    <motion.div
                                        key="step2"
                                        initial={{ opacity: 0, x: -20 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        exit={{ opacity: 0, x: 20 }}
                                        transition={{ duration: 0.2 }}
                                        className="absolute inset-0 flex items-center justify-center"
                                    >
                                        <div className="absolute inset-0 bg-gradient-to-b from-[#181a20]/0 to-[#181a20] z-10 pointer-events-none" />

                                        {/* Background Card */}
                                        <div className="absolute top-2 right-8 w-[220px] bg-white rounded-xl shadow-lg p-3 z-0 transform rotate-[8deg] opacity-90">
                                            <div className="flex justify-between items-center bg-[#f8fafc] rounded-lg p-2 mb-3 border border-[#f1f5f9]">
                                                <div className="w-6 h-6 bg-white rounded flex items-center justify-center shadow-sm text-[#94a3b8] font-bold">-</div>
                                                <div className="text-center">
                                                    <div className="text-black font-black text-2xl leading-none tracking-tight">$100</div>
                                                    <div className="text-[#94a3b8] text-[10px] font-bold uppercase tracking-wide mt-1">Win <span className="text-[#22c55e]">$133</span></div>
                                                </div>
                                                <div className="w-6 h-6 bg-white rounded flex items-center justify-center shadow-sm text-[#94a3b8] font-bold">+</div>
                                            </div>
                                            <div className="w-full bg-[#ef4444] text-white font-bold py-2 rounded-lg text-center shadow-[0_4px_0_#dc2626]">Buy No</div>
                                        </div>

                                        {/* Foreground Card */}
                                        <div className="w-[240px] bg-white rounded-xl shadow-[0_15px_40px_rgba(0,0,0,0.6)] p-4 relative z-10 transform rotate-[-4deg] mt-8 mr-10">
                                            <div className="flex justify-between items-center bg-[#f8fafc] rounded-lg p-3 mb-3 border border-[#f1f5f9]">
                                                <div className="w-7 h-7 bg-white rounded flex items-center justify-center shadow-sm text-[#94a3b8] font-bold">-</div>
                                                <div className="text-center">
                                                    <div className="text-black font-black text-[32px] leading-none tracking-tight">$100</div>
                                                    <div className="text-[#94a3b8] text-[11px] font-bold uppercase tracking-wide mt-1">To Win <span className="text-[#22c55e]">$400</span></div>
                                                </div>
                                                <div className="w-7 h-7 bg-white rounded flex items-center justify-center shadow-sm text-[#94a3b8] font-bold">+</div>
                                            </div>
                                            <div className="w-full bg-[#22c55e] text-white font-bold py-2.5 rounded-lg text-center shadow-[0_4px_0_#16a34a]">Buy Yes</div>
                                        </div>
                                    </motion.div>
                                )}

                                {step === 3 && (
                                    <motion.div
                                        key="step3"
                                        initial={{ opacity: 0, x: -20 }}
                                        animate={{ opacity: 1, x: 0 }}
                                        exit={{ opacity: 0, x: 20 }}
                                        transition={{ duration: 0.2 }}
                                        className="absolute inset-0 flex items-center justify-center overflow-hidden"
                                    >
                                        <div className="absolute inset-0 bg-gradient-to-b from-[#181a20]/0 to-[#181a20] z-20 pointer-events-none" />

                                        {/* Confetti */}
                                        <div className="absolute inset-0 z-0 flex flex-wrap gap-4 overflow-hidden opacity-60 pointer-events-none">
                                            {[...Array(25)].map((_, i) => (
                                                <div
                                                    key={i}
                                                    className={`w-1.5 h-3 ${['bg-[#3b82f6]', 'bg-[#22c55e]', 'bg-[#a855f7]', 'bg-[#eab308]', 'bg-[#ef4444]'][i % 5]} rounded-sm`}
                                                    style={{
                                                        top: `${(i * 17) % 100}%`,
                                                        left: `${(i * 23) % 100}%`,
                                                        position: 'absolute',
                                                        transform: `rotate(${(i * 53) % 180}deg)`
                                                    }}
                                                />
                                            ))}
                                        </div>

                                        <div className="w-[260px] bg-white rounded-t-xl rounded-b-sm shadow-[0_15px_40px_rgba(0,0,0,0.6)] relative z-10">
                                            <div className="p-5 pb-6">
                                                <div className="flex justify-between items-start mb-5 gap-3">
                                                    <div className="text-black font-extrabold text-[15px] leading-snug">Will there be a US recession this year?</div>
                                                    <div className="text-[#22c55e] shrink-0 mt-1">
                                                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="w-5 h-5"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"></polyline><polyline points="16 7 22 7 22 13"></polyline></svg>
                                                    </div>
                                                </div>

                                                <div className="space-y-3 mb-5">
                                                    <div className="flex justify-between items-center">
                                                        <span className="text-[#94a3b8] text-[13px] font-bold">Odds</span>
                                                        <div className="w-10 h-3 bg-[#f1f5f9] rounded-full" />
                                                    </div>
                                                    <div className="flex justify-between items-center">
                                                        <span className="text-[#94a3b8] text-[13px] font-bold">Amount</span>
                                                        <div className="w-14 h-3 bg-[#f1f5f9] rounded-full" />
                                                    </div>
                                                    <div className="flex justify-between items-end mt-4 pt-4 border-t border-[#f1f5f9] border-dashed">
                                                        <span className="text-black text-[14px] font-extrabold">To Win</span>
                                                        <span className="text-[#22c55e] font-black text-[28px] leading-none">$250</span>
                                                    </div>
                                                </div>

                                                <div className="w-full bg-[#60a5fa] hover:bg-[#3b82f6] transition-colors text-white font-bold py-3 rounded-lg text-center cursor-pointer">Cash Out</div>
                                            </div>

                                            {/* Receipt zig-zag bottom */}
                                            <div className="absolute -bottom-1.5 left-0 w-full h-3 flex overflow-hidden">
                                                {[...Array(22)].map((_, i) => (
                                                    <div key={i} className="w-3 h-3 bg-[#181a20] rounded-full shrink-0 -ml-0.5" />
                                                ))}
                                            </div>
                                        </div>
                                    </motion.div>
                                )}
                            </AnimatePresence>

                        </div>

                        {/* Text Content */}
                        <div className="flex-1 flex flex-col pt-4">
                            <h3 className="text-[20px] font-extrabold text-white mb-3">
                                {stepContent[step - 1].title}
                            </h3>
                            <p className="text-[15px] text-[#94a3b8] leading-relaxed mb-8 flex-1">
                                {stepContent[step - 1].description}
                            </p>

                            {step === 3 && (
                                <p className="text-[12px] text-[#64748b] mb-4 text-center">
                                    Trading is subject to eligibility requirements and <span className="underline cursor-pointer">Terms of Use</span>.
                                </p>
                            )}

                            <Button
                                onClick={handleNext}
                                className="w-full bg-[#0e83ff] hover:bg-[#0c70df] text-white font-bold h-12 rounded-[8px] text-[16px]"
                            >
                                {step === 3 ? 'Get Started' : 'Next'}
                            </Button>
                        </div>
                    </motion.div>
                </div>
            )}
        </AnimatePresence>
    );
}
