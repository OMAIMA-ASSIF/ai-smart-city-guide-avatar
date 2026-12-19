import type { LucideIcon } from 'lucide-react-native';
import {
    AlertCircle,
    ArrowForward,
    ArrowLeft,
    ArrowRight,
    Bed,
    Bell,
    Bookmark,
    Camera,
    Check,
    CheckCircle,
    ChevronDown,
    ChevronRight,
    Clock,
    Compass,
    CreditCard,
    Edit3,
    Eye,
    EyeOff,
    Globe,
    HelpCircle,
    Home,
    Image,
    Languages,
    Loader2,
    Lock,
    LogIn,
    LogOut,
    Mail,
    Map,
    MapPin,
    Menu,
    MessageCircle,
    MessageSquare,
    Mic,
    Moon,
    Navigation,
    Pause,
    Plane,
    Play,
    Plus,
    Search,
    Settings,
    Shield,
    Square,
    Star,
    Sun,
    User,
    UserPlus,
    Utensils,
    X,
} from 'lucide-react-native';
import React from 'react';
import { View } from 'react-native';

// Icon name to component mapping
const iconMap: Record<string, LucideIcon> = {
    'alert-circle': AlertCircle,
    'arrow-forward': ArrowForward,
    'arrow-left': ArrowLeft,
    'arrow-right': ArrowRight,
    'bed': Bed,
    'bell': Bell,
    'bookmark': Bookmark,
    'camera': Camera,
    'check': Check,
    'check-circle': CheckCircle,
    'chevron-down': ChevronDown,
    'chevron-right': ChevronRight,
    'clock': Clock,
    'compass': Compass,
    'credit-card': CreditCard,
    'edit': Edit3,
    'eye': Eye,
    'eye-off': EyeOff,
    'globe': Globe,
    'help-circle': HelpCircle,
    'home': Home,
    'image': Image,
    'languages': Languages,
    'loader': Loader2,
    'lock': Lock,
    'log-in': LogIn,
    'log-out': LogOut,
    'mail': Mail,
    'map': Map,
    'map-pin': MapPin,
    'menu': Menu,
    'message-circle': MessageCircle,
    'message-square': MessageSquare,
    'mic': Mic,
    'moon': Moon,
    'navigation': Navigation,
    'pause': Pause,
    'plane': Plane,
    'play': Play,
    'plus': Plus,
    'search': Search,
    'settings': Settings,
    'shield': Shield,
    'square': Square,
    'star': Star,
    'sun': Sun,
    'user': User,
    'user-plus': UserPlus,
    'utensils': Utensils,
    'x': X,
};

// Size presets
const sizePresets = {
    xs: 14,
    sm: 16,
    md: 20,
    lg: 24,
    xl: 28,
    '2xl': 32,
};

interface IconProps {
    name: keyof typeof iconMap;
    size?: keyof typeof sizePresets | number;
    color?: string;
    strokeWidth?: number;
    style?: any;
}

export function Icon({
    name,
    size = 'md',
    color = '#94a3b8',
    strokeWidth = 2,
    style
}: IconProps) {
    const IconComponent = iconMap[name];

    if (!IconComponent) {
        console.warn(`Icon "${name}" not found`);
        return <View style={[{ width: 20, height: 20 }, style]} />;
    }

    const iconSize = typeof size === 'number' ? size : sizePresets[size];

    return (
        <IconComponent
            size={iconSize}
            color={color}
            strokeWidth={strokeWidth}
            style={style}
        />
    );
}

export default Icon;
