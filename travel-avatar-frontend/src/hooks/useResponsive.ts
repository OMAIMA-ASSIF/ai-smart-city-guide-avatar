/**
 * useResponsive Hook
 * 
 * Custom hook for responsive breakpoint detection.
 * Provides viewport-aware state for adaptive layouts.
 */

import { useEffect, useState } from 'react';
import { Dimensions, Platform } from 'react-native';

// Breakpoint definitions (matching Tailwind config)
const BREAKPOINTS = {
    xs: 480,
    sm: 640,
    md: 768,
    lg: 1024,
    xl: 1280,
    '2xl': 1536,
} as const;

export interface ResponsiveState {
    width: number;
    height: number;
    isMobile: boolean;      // < 768px
    isTablet: boolean;      // 768px - 1023px
    isDesktop: boolean;     // >= 1024px
    isLargeDesktop: boolean; // >= 1280px
    breakpoint: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
}

function getBreakpoint(width: number): ResponsiveState['breakpoint'] {
    if (width >= BREAKPOINTS['2xl']) return '2xl';
    if (width >= BREAKPOINTS.xl) return 'xl';
    if (width >= BREAKPOINTS.lg) return 'lg';
    if (width >= BREAKPOINTS.md) return 'md';
    if (width >= BREAKPOINTS.sm) return 'sm';
    return 'xs';
}

function getResponsiveState(width: number, height: number): ResponsiveState {
    return {
        width,
        height,
        isMobile: width < BREAKPOINTS.md,
        isTablet: width >= BREAKPOINTS.md && width < BREAKPOINTS.lg,
        isDesktop: width >= BREAKPOINTS.lg,
        isLargeDesktop: width >= BREAKPOINTS.xl,
        breakpoint: getBreakpoint(width),
    };
}

export function useResponsive(): ResponsiveState {
    const [state, setState] = useState<ResponsiveState>(() => {
        const { width, height } = Dimensions.get('window');
        return getResponsiveState(width, height);
    });

    useEffect(() => {
        // On web, we can use window resize events for more accurate detection
        if (Platform.OS === 'web' && typeof window !== 'undefined') {
            const handleResize = () => {
                setState(getResponsiveState(window.innerWidth, window.innerHeight));
            };

            // Set initial state from window
            handleResize();

            window.addEventListener('resize', handleResize);
            return () => window.removeEventListener('resize', handleResize);
        }

        // On native, use Dimensions change listener
        const subscription = Dimensions.addEventListener('change', ({ window }) => {
            setState(getResponsiveState(window.width, window.height));
        });

        return () => subscription?.remove();
    }, []);

    return state;
}

export function useBreakpoint(breakpoint: keyof typeof BREAKPOINTS): boolean {
    const { width } = useResponsive();
    return width >= BREAKPOINTS[breakpoint];
}

export function useAvatarSize(): { width: number; height: number } {
    const { isMobile, isTablet, isDesktop, height } = useResponsive();

    if (isDesktop) {
        return { width: 380, height: 480 };
    }
    if (isTablet) {
        return { width: 300, height: 400 };
    }
    // Mobile - adjust based on screen height
    if (height < 700) {
        return { width: 240, height: 300 }; // Small mobile
    }
    if (height < 800) {
        return { width: 260, height: 340 }; // Medium mobile
    }
    return { width: 280, height: 360 }; // Large mobile
}

export default useResponsive;
