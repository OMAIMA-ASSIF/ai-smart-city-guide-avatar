import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
    Modal,
    Text,
    TouchableOpacity,
    TouchableWithoutFeedback,
    View
} from 'react-native';

export type AlertType = 'success' | 'error' | 'warning' | 'info' | 'confirm';

interface AlertButton {
    text: string;
    onPress?: () => void;
    style?: 'default' | 'cancel' | 'destructive';
}

interface CustomAlertProps {
    visible: boolean;
    type?: AlertType;
    title: string;
    message?: string;
    buttons?: AlertButton[];
    onClose: () => void;
}

const alertConfig = {
    success: {
        icon: 'checkmark-circle',
        color: '#10b981',
        bgColor: 'rgba(16, 185, 129, 0.15)',
    },
    error: {
        icon: 'close-circle',
        color: '#ef4444',
        bgColor: 'rgba(239, 68, 68, 0.15)',
    },
    warning: {
        icon: 'warning',
        color: '#f59e0b',
        bgColor: 'rgba(245, 158, 11, 0.15)',
    },
    info: {
        icon: 'information-circle',
        color: '#0ea5e9',
        bgColor: 'rgba(14, 165, 233, 0.15)',
    },
    confirm: {
        icon: 'help-circle',
        color: '#8b5cf6',
        bgColor: 'rgba(139, 92, 246, 0.15)',
    },
};

export function CustomAlert({
    visible,
    type = 'info',
    title,
    message,
    buttons = [{ text: 'OK', style: 'default' }],
    onClose,
}: CustomAlertProps) {
    const config = alertConfig[type];

    const getButtonStyle = (style?: 'default' | 'cancel' | 'destructive') => {
        switch (style) {
            case 'destructive':
                return 'bg-red-500 active:bg-red-600';
            case 'cancel':
                return 'bg-slate-700 active:bg-slate-600';
            default:
                return 'bg-sky-500 active:bg-sky-600';
        }
    };

    return (
        <Modal
            visible={visible}
            transparent
            animationType="fade"
            onRequestClose={onClose}
        >
            <TouchableWithoutFeedback onPress={onClose}>
                <View className="flex-1 bg-black/60 justify-center items-center px-6">
                    <TouchableWithoutFeedback>
                        <View
                            className="w-full max-w-sm bg-slate-800 rounded-3xl p-6 border border-slate-700"
                            style={{
                                shadowColor: '#000',
                                shadowOffset: { width: 0, height: 10 },
                                shadowOpacity: 0.5,
                                shadowRadius: 20,
                                elevation: 20,
                            }}
                        >
                            {/* Icon */}
                            <View
                                className="w-16 h-16 rounded-full items-center justify-center self-center mb-4"
                                style={{ backgroundColor: config.bgColor }}
                            >
                                <Ionicons
                                    name={config.icon as any}
                                    size={36}
                                    color={config.color}
                                />
                            </View>

                            {/* Title */}
                            <Text className="text-white text-xl font-bold text-center mb-2">
                                {title}
                            </Text>

                            {/* Message */}
                            {message ? (
                                <Text className="text-slate-400 text-center text-base mb-6">
                                    {message}
                                </Text>
                            ) : (
                                <View className="mb-4" />
                            )}

                            {/* Buttons */}
                            <View
                                className="flex-row"
                                style={{
                                    gap: buttons.length > 1 ? 12 : 0,
                                    marginTop: 4
                                }}
                            >
                                {buttons.map((button, index) => (
                                    <TouchableOpacity
                                        key={index}
                                        onPress={() => {
                                            button.onPress?.();
                                            onClose();
                                        }}
                                        className={`flex-1 py-4 rounded-xl items-center ${getButtonStyle(
                                            button.style
                                        )}`}
                                    >
                                        <Text
                                            className={`font-semibold text-base ${button.style === 'cancel' ? 'text-slate-300' : 'text-white'
                                                }`}
                                        >
                                            {button.text}
                                        </Text>
                                    </TouchableOpacity>
                                ))}
                            </View>
                        </View>
                    </TouchableWithoutFeedback>
                </View>
            </TouchableWithoutFeedback>
        </Modal>
    );
}

export default CustomAlert;
