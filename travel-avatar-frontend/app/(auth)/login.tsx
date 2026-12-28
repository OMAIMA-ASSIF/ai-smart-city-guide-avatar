import { Link, router } from 'expo-router';
import {
    AlertCircle,
    ArrowRight,
    Camera,
    Eye,
    EyeOff,
    Lock,
    LogIn,
    Mail,
    Map,
    MessageSquare,
    Shield,
    User,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
    ActivityIndicator,
    Image,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    Text,
    TextInput,
    TouchableOpacity,
    View,
} from 'react-native';

const APP_LOGO = require('../../assets/images/icon.png');
import { useAuth } from '../../src/hooks/useAuth';
import { useResponsive } from '../../src/hooks/useResponsive';
import { useThemeColors } from '../../src/stores/themeStore';

interface FieldErrors {
    email?: string;
    password?: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function LoginScreen() {
    const { t } = useTranslation();
    const { isDesktop, isTablet } = useResponsive();
    const { colors, isDark } = useThemeColors();
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [localLoading, setLocalLoading] = useState(false);
    const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
    const [touched, setTouched] = useState({ email: false, password: false });
    const { login, error, clearError } = useAuth();
    const errorMessage = error
        ? t(`auth.errors.${error}`, { defaultValue: t('auth.errors.unknown') })
        : null;

    const handleEmailChange = (text: string) => {
        setEmail(text);
        if (fieldErrors.email) {
            setFieldErrors(prev => ({ ...prev, email: undefined }));
        }
        clearError();
    };

    const handlePasswordChange = (text: string) => {
        setPassword(text);
        if (fieldErrors.password) {
            setFieldErrors(prev => ({ ...prev, password: undefined }));
        }
        clearError();
    };

    const validateForm = (): boolean => {
        const errors: FieldErrors = {};
        let isValid = true;

        setTouched({ email: true, password: true });

        if (!email.trim()) {
            errors.email = t('common.fieldRequired');
            isValid = false;
        } else if (!EMAIL_REGEX.test(email.trim())) {
            errors.email = t('auth.invalidEmail');
            isValid = false;
        }

        if (!password.trim()) {
            errors.password = t('common.fieldRequired');
            isValid = false;
        }

        setFieldErrors(errors);
        return isValid;
    };

    const handleLogin = async () => {
        if (!validateForm()) return;

        setLocalLoading(true);
        clearError();

        const result = await login({ email: email.trim().toLowerCase(), password });

        setLocalLoading(false);

        if (result.success) {
            router.replace('/(protected)/home');
        }
    };

    const getInputBorderStyle = (fieldName: 'email' | 'password') => {
        if (fieldErrors[fieldName]) {
            return colors.status.error;
        }
        return colors.border.default;
    };

    const getIconColor = (fieldName: 'email' | 'password') => {
        return fieldErrors[fieldName] ? colors.status.error : colors.text.muted;
    };

    // Desktop layout
    if (isDesktop) {
        return (
            <View className="flex-1 flex-row" style={{ backgroundColor: colors.bg.primary }}>
                {/* Left side - Branding */}
                <View
                    className="flex-1 items-center justify-center p-12"
                    style={Platform.OS === 'web' ? {
                        background: isDark
                            ? 'linear-gradient(135deg, rgba(14,165,233,0.15) 0%, rgba(139,92,246,0.1) 50%, rgba(15,23,42,1) 100%)'
                            : 'linear-gradient(135deg, rgba(2,132,199,0.1) 0%, rgba(99,102,241,0.08) 50%, rgba(248,250,252,1) 100%)',
                    } as any : { backgroundColor: colors.bg.secondary }}
                >
                    <View
                        className="w-28 h-28 rounded-3xl items-center justify-center mb-8 overflow-hidden"
                        style={Platform.OS === 'web' ? {
                            width: 112,
                            height: 112,
                            boxShadow: '0 20px 40px rgba(14, 165, 233, 0.3)',
                        } as any : { width: 112, height: 112, backgroundColor: colors.accent.primary }}
                    >
                        <Image source={APP_LOGO} style={{ width: 112, height: 112 }} resizeMode="contain" />
                    </View>
                    <Text style={{ color: colors.text.primary }} className="text-4xl font-bold mb-3">{t('common.appName')}</Text>
                    <Text style={{ color: colors.text.secondary }} className="text-lg text-center max-w-md">
                        {t('common.appTagline')}
                    </Text>
                    <View className="flex-row mt-12">
                        {[
                            { Icon: Map, label: t('auth.features.explorer') },
                            { Icon: MessageSquare, label: t('auth.features.guide') },
                            { Icon: Camera, label: t('auth.features.photos') },
                        ].map((item, i) => (
                            <View key={i} className="items-center mx-6">
                                <View
                                    className="w-14 h-14 rounded-xl items-center justify-center mb-2"
                                    style={{ backgroundColor: colors.accent.muted }}
                                >
                                    <item.Icon size={24} color={colors.accent.primary} />
                                </View>
                                <Text style={{ color: colors.text.secondary }} className="text-sm">{item.label}</Text>
                            </View>
                        ))}
                    </View>
                </View>

                {/* Right side - Form */}
                <View className="w-[480px] items-center justify-center p-12"
                    style={{
                        borderLeftWidth: 1,
                        borderLeftColor: colors.border.subtle,
                        backgroundColor: colors.bg.primary,
                    }}
                >
                    <View className="w-full max-w-sm">
                        <View className="items-center mb-10">
                            <View
                                className="w-16 h-16 rounded-2xl items-center justify-center mb-5 shadow-lg overflow-hidden"
                                style={{ width: 64, height: 64 }}
                            >
                                <Image source={APP_LOGO} style={{ width: 64, height: 64 }} resizeMode="contain" />
                            </View>
                            <Text style={{ color: colors.text.primary }} className="text-3xl font-bold mb-2">
                                {t('auth.welcome')}
                            </Text>
                            <Text style={{ color: colors.text.secondary }} className="text-base text-center">
                                {t('auth.loginSubtitle')}
                            </Text>
                        </View>

                        {/* Form */}
                        <View>
                            <View className="mb-4">
                                <Text style={{ color: colors.text.secondary }} className="text-sm font-medium mb-2 ml-1">
                                    {t('auth.email')}
                                </Text>
                                <View
                                    className="flex-row items-center rounded-xl px-4"
                                    style={{
                                        backgroundColor: isDark ? 'rgba(51, 65, 85, 0.5)' : 'rgba(241, 245, 249, 0.8)',
                                        borderWidth: 1,
                                        borderColor: getInputBorderStyle('email'),
                                    }}
                                >
                                    <Mail size={20} color={getIconColor('email')} />
                                    <TextInput
                                        className="flex-1 py-3.5 px-3 text-base"
                                        style={{ color: colors.text.primary }}
                                        placeholder={t('auth.emailPlaceholder')}
                                        placeholderTextColor={colors.text.muted}
                                        value={email}
                                        onChangeText={handleEmailChange}
                                        onBlur={() => setTouched(prev => ({ ...prev, email: true }))}
                                        keyboardType="email-address"
                                        autoCapitalize="none"
                                        autoCorrect={false}
                                    />
                                </View>
                                {fieldErrors.email && (
                                    <View className="flex-row items-center mt-2 ml-1">
                                        <AlertCircle size={14} color={colors.status.error} />
                                        <Text style={{ color: colors.status.error }} className="text-sm ml-1">{fieldErrors.email}</Text>
                                    </View>
                                )}
                            </View>

                            <View className="mb-5">
                                <Text style={{ color: colors.text.secondary }} className="text-sm font-medium mb-2 ml-1">
                                    {t('auth.password')}
                                </Text>
                                <View
                                    className="flex-row items-center rounded-xl px-4"
                                    style={{
                                        backgroundColor: isDark ? 'rgba(51, 65, 85, 0.5)' : 'rgba(241, 245, 249, 0.8)',
                                        borderWidth: 1,
                                        borderColor: getInputBorderStyle('password'),
                                    }}
                                >
                                    <Lock size={20} color={getIconColor('password')} />
                                    <TextInput
                                        className="flex-1 py-3.5 px-3 text-base"
                                        style={{ color: colors.text.primary }}
                                        placeholder={t('auth.passwordPlaceholder')}
                                        placeholderTextColor={colors.text.muted}
                                        value={password}
                                        onChangeText={handlePasswordChange}
                                        onBlur={() => setTouched(prev => ({ ...prev, password: true }))}
                                        secureTextEntry={!showPassword}
                                        autoCapitalize="none"
                                    />
                                    <TouchableOpacity onPress={() => setShowPassword(!showPassword)} className="p-2">
                                        {showPassword ? (
                                            <EyeOff size={20} color={colors.text.muted} />
                                        ) : (
                                            <Eye size={20} color={colors.text.muted} />
                                        )}
                                    </TouchableOpacity>
                                </View>
                                {fieldErrors.password && (
                                    <View className="flex-row items-center mt-2 ml-1">
                                        <AlertCircle size={14} color={colors.status.error} />
                                        <Text style={{ color: colors.status.error }} className="text-sm ml-1">{fieldErrors.password}</Text>
                                    </View>
                                )}
                            </View>

                            {errorMessage && (
                                <View
                                    className="rounded-xl p-3 mb-4"
                                    style={{ backgroundColor: 'rgba(239, 68, 68, 0.15)', borderWidth: 1, borderColor: 'rgba(239, 68, 68, 0.3)' }}
                                >
                                    <View className="flex-row items-center justify-center">
                                        <AlertCircle size={16} color={colors.status.error} />
                                        <Text style={{ color: colors.status.error }} className="text-center ml-2 text-sm">{errorMessage}</Text>
                                    </View>
                                </View>
                            )}

                            <TouchableOpacity
                                onPress={handleLogin}
                                disabled={localLoading}
                                className="py-4 rounded-xl items-center flex-row justify-center"
                                style={[
                                    { backgroundColor: localLoading ? colors.accent.muted : colors.accent.primary },
                                    Platform.OS === 'web' ? {
                                        cursor: localLoading ? 'wait' : 'pointer',
                                        transition: 'all 0.2s ease',
                                        boxShadow: '0 4px 15px rgba(14, 165, 233, 0.3)',
                                    } as any : {
                                        shadowColor: colors.accent.primary,
                                        shadowOffset: { width: 0, height: 4 },
                                        shadowOpacity: 0.3,
                                        shadowRadius: 8,
                                    },
                                ]}
                            >
                                {localLoading ? (
                                    <ActivityIndicator color="white" size="small" />
                                ) : (
                                    <>
                                        <LogIn size={20} color="white" />
                                        <Text className="text-white font-bold text-base ml-2">{t('auth.login')}</Text>
                                    </>
                                )}
                            </TouchableOpacity>
                        </View>

                        <View className="flex-row justify-center mt-6">
                            <Text style={{ color: colors.text.secondary }}>{t('auth.noAccount')} </Text>
                            <Link href="/(auth)/register" asChild>
                                <TouchableOpacity className="flex-row items-center">
                                    <Text style={{ color: colors.accent.primary }} className="font-semibold">{t('auth.register')}</Text>
                                </TouchableOpacity>
                            </Link>
                        </View>

                        <View className="items-center mt-6">
                            <View
                                className="flex-row items-center px-4 py-2 rounded-full"
                                style={{ backgroundColor: isDark ? 'rgba(51, 65, 85, 0.3)' : 'rgba(241, 245, 249, 0.8)' }}
                            >
                                <Shield size={14} color={colors.status.success} />
                                <Text style={{ color: colors.text.muted }} className="text-xs ml-2">{t('auth.secureLogin')}</Text>
                            </View>
                        </View>
                    </View>
                </View>
            </View>
        );
    }

    // Mobile/Tablet layout
    return (
        <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            className="flex-1"
            style={{ backgroundColor: colors.bg.primary }}
        >
            <ScrollView
                contentContainerStyle={{ flexGrow: 1 }}
                keyboardShouldPersistTaps="handled"
            >
                <View
                    className="flex-1 justify-center py-12"
                    style={{
                        paddingHorizontal: isTablet ? 80 : 24,
                        maxWidth: isTablet ? 500 : undefined,
                        alignSelf: isTablet ? 'center' : undefined,
                        width: isTablet ? '100%' : undefined,
                    }}
                >
                    {/* Header */}
                    <View className="items-center mb-10">
                        <View
                            className="rounded-3xl items-center justify-center mb-4 shadow-lg overflow-hidden"
                            style={{
                                width: isTablet ? 88 : 80,
                                height: isTablet ? 88 : 80,
                            }}
                        >
                            <Image
                                source={APP_LOGO}
                                style={{ width: isTablet ? 88 : 80, height: isTablet ? 88 : 80 }}
                                resizeMode="contain"
                            />
                        </View>
                        <Text
                            className="font-bold tracking-tight mb-2"
                            style={{ fontSize: isTablet ? 20 : 18, color: colors.accent.primary }}
                        >
                            {t('common.appName')}
                        </Text>
                        <Text
                            className="font-bold mb-2"
                            style={{ fontSize: isTablet ? 40 : 32, color: colors.text.primary }}
                        >
                            {t('auth.welcome')}
                        </Text>
                        <Text
                            className="text-center"
                            style={{ fontSize: isTablet ? 18 : 16, color: colors.text.secondary }}
                        >
                            {t('auth.loginSubtitle')}
                        </Text>
                    </View>

                    {/* Form */}
                    <View>
                        {/* Email Input */}
                        <View className="mb-4">
                            <Text style={{ color: colors.text.secondary }} className="text-sm font-medium mb-2 ml-1">
                                {t('auth.email')}
                            </Text>
                            <View
                                className="flex-row items-center rounded-2xl px-4"
                                style={{
                                    backgroundColor: isDark ? 'rgba(51, 65, 85, 0.5)' : 'rgba(241, 245, 249, 0.8)',
                                    borderWidth: 1,
                                    borderColor: getInputBorderStyle('email'),
                                }}
                            >
                                <Mail size={20} color={getIconColor('email')} />
                                <TextInput
                                    className="flex-1 py-4 px-3 text-base"
                                    style={{ color: colors.text.primary }}
                                    placeholder={t('auth.emailPlaceholder')}
                                    placeholderTextColor={colors.text.muted}
                                    value={email}
                                    onChangeText={handleEmailChange}
                                    onBlur={() => setTouched(prev => ({ ...prev, email: true }))}
                                    keyboardType="email-address"
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                />
                            </View>
                            {fieldErrors.email && (
                                <View className="flex-row items-center mt-2 ml-1">
                                    <AlertCircle size={14} color={colors.status.error} />
                                    <Text style={{ color: colors.status.error }} className="text-sm ml-1">{fieldErrors.email}</Text>
                                </View>
                            )}
                        </View>

                        {/* Password Input */}
                        <View className="mb-4">
                            <Text style={{ color: colors.text.secondary }} className="text-sm font-medium mb-2 ml-1">
                                {t('auth.password')}
                            </Text>
                            <View
                                className="flex-row items-center rounded-2xl px-4"
                                style={{
                                    backgroundColor: isDark ? 'rgba(51, 65, 85, 0.5)' : 'rgba(241, 245, 249, 0.8)',
                                    borderWidth: 1,
                                    borderColor: getInputBorderStyle('password'),
                                }}
                            >
                                <Lock size={20} color={getIconColor('password')} />
                                <TextInput
                                    className="flex-1 py-4 px-3 text-base"
                                    style={{ color: colors.text.primary }}
                                    placeholder={t('auth.passwordPlaceholder')}
                                    placeholderTextColor={colors.text.muted}
                                    value={password}
                                    onChangeText={handlePasswordChange}
                                    onBlur={() => setTouched(prev => ({ ...prev, password: true }))}
                                    secureTextEntry={!showPassword}
                                    autoCapitalize="none"
                                />
                                <TouchableOpacity onPress={() => setShowPassword(!showPassword)} className="p-2">
                                    {showPassword ? (
                                        <EyeOff size={20} color={colors.text.muted} />
                                    ) : (
                                        <Eye size={20} color={colors.text.muted} />
                                    )}
                                </TouchableOpacity>
                            </View>
                            {fieldErrors.password && (
                                <View className="flex-row items-center mt-2 ml-1">
                                    <AlertCircle size={14} color={colors.status.error} />
                                    <Text style={{ color: colors.status.error }} className="text-sm ml-1">{fieldErrors.password}</Text>
                                </View>
                            )}
                        </View>

                        {/* API Error Display */}
                        {errorMessage && (
                            <View
                                className="rounded-xl p-4 mb-4"
                                style={{ backgroundColor: 'rgba(239, 68, 68, 0.15)', borderWidth: 1, borderColor: 'rgba(239, 68, 68, 0.3)' }}
                            >
                                <View className="flex-row items-center justify-center">
                                    <AlertCircle size={18} color={colors.status.error} />
                                    <Text style={{ color: colors.status.error }} className="text-center ml-2">{errorMessage}</Text>
                                </View>
                            </View>
                        )}

                        {/* Login Button */}
                        <TouchableOpacity
                            onPress={handleLogin}
                            disabled={localLoading}
                            className="py-4 rounded-2xl items-center shadow-lg flex-row justify-center"
                            style={{
                                backgroundColor: localLoading ? colors.accent.muted : colors.accent.primary,
                                shadowColor: colors.accent.primary,
                                shadowOffset: { width: 0, height: 4 },
                                shadowOpacity: 0.3,
                                shadowRadius: 8,
                            }}
                        >
                            {localLoading ? (
                                <ActivityIndicator color="white" size="small" />
                            ) : (
                                <>
                                    <LogIn size={22} color="white" />
                                    <Text className="text-white font-bold text-lg ml-2">{t('auth.login')}</Text>
                                </>
                            )}
                        </TouchableOpacity>
                    </View>

                    {/* Register Link */}
                    <View className="flex-row justify-center mt-8">
                        <Text style={{ color: colors.text.secondary }}>{t('auth.noAccount')} </Text>
                        <Link href="/(auth)/register" asChild>
                            <TouchableOpacity className="flex-row items-center">
                                <Text style={{ color: colors.accent.primary }} className="font-semibold">{t('auth.register')}</Text>
                                <ArrowRight size={16} color={colors.accent.primary} style={{ marginLeft: 4 }} />
                            </TouchableOpacity>
                        </Link>
                    </View>

                    {/* Secure Login Badge */}
                    <View className="items-center mt-8">
                        <View
                            className="flex-row items-center px-4 py-2 rounded-full"
                            style={{ backgroundColor: isDark ? 'rgba(51, 65, 85, 0.3)' : 'rgba(241, 245, 249, 0.8)' }}
                        >
                            <Shield size={16} color={colors.status.success} />
                            <Text style={{ color: colors.text.muted }} className="text-xs ml-2">{t('auth.secureLogin')}</Text>
                        </View>
                    </View>
                </View>
            </ScrollView>
        </KeyboardAvoidingView>
    );
}
