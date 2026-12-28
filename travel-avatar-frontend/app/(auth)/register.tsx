import { Link, router } from 'expo-router';
import {
    AlertCircle,
    ArrowRight,
    CheckCircle,
    Eye,
    EyeOff,
    ImageIcon,
    Lock,
    Mail,
    MessageSquare,
    Plane,
    User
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
    name?: string;
    email?: string;
    password?: string;
    confirmPassword?: string;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

export default function RegisterScreen() {
    const { t } = useTranslation();
    const { isDesktop, isTablet } = useResponsive();
    const { colors, isDark } = useThemeColors();
    const [name, setName] = useState('');
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [showConfirmPassword, setShowConfirmPassword] = useState(false);
    const [localLoading, setLocalLoading] = useState(false);
    const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
    const [touched, setTouched] = useState({ name: false, email: false, password: false, confirmPassword: false });
    const { register, error, clearError } = useAuth();
    const errorMessage = error
        ? t(`auth.errors.${error}`, { defaultValue: t('auth.errors.unknown') })
        : null;

    const handleNameChange = (text: string) => {
        setName(text);
        if (fieldErrors.name) setFieldErrors(prev => ({ ...prev, name: undefined }));
        clearError();
    };

    const handleEmailChange = (text: string) => {
        setEmail(text);
        if (fieldErrors.email) setFieldErrors(prev => ({ ...prev, email: undefined }));
        clearError();
    };

    const handlePasswordChange = (text: string) => {
        setPassword(text);
        if (fieldErrors.password) setFieldErrors(prev => ({ ...prev, password: undefined }));
        clearError();
    };

    const handleConfirmPasswordChange = (text: string) => {
        setConfirmPassword(text);
        if (fieldErrors.confirmPassword) setFieldErrors(prev => ({ ...prev, confirmPassword: undefined }));
        clearError();
    };

    const validateForm = (): boolean => {
        const errors: FieldErrors = {};
        let isValid = true;
        setTouched({ name: true, email: true, password: true, confirmPassword: true });

        if (!name.trim()) {
            errors.name = t('common.fieldRequired');
            isValid = false;
        }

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
        } else if (password.length < MIN_PASSWORD_LENGTH) {
            errors.password = t('auth.minChars', { count: MIN_PASSWORD_LENGTH });
            isValid = false;
        }

        if (password !== confirmPassword) {
            errors.confirmPassword = t('auth.passwordMismatch');
            isValid = false;
        }

        setFieldErrors(errors);
        return isValid;
    };

    const handleRegister = async () => {
        if (!validateForm()) return;

        setLocalLoading(true);
        clearError();

        const result = await register({
            name: name.trim(),
            email: email.trim().toLowerCase(),
            password,
        });

        setLocalLoading(false);

        if (result.success) {
            router.replace('/(protected)/home');
        }
    };

    const getIconColor = (fieldName: keyof FieldErrors) => {
        if (fieldErrors[fieldName]) return colors.status.error;
        return touched[fieldName as keyof typeof touched] ? colors.accent.primary : colors.text.muted;
    };

    const Header = () => (
        <View className="items-center mb-8">
            <View
                className="w-20 h-20 rounded-3xl items-center justify-center mb-4 shadow-lg overflow-hidden"
                style={{
                    width: 80,
                    height: 80,
                    shadowColor: colors.accent.primary,
                    shadowOpacity: 0.4,
                    shadowRadius: 15,
                }}
            >
                <Image source={APP_LOGO} style={{ width: 80, height: 80 }} resizeMode="contain" />
            </View>
            <Text className="text-lg font-bold tracking-tight mb-2" style={{ color: colors.accent.primary }}>
                {t('common.appName')}
            </Text>
            <Text className="text-4xl font-bold mb-3 tracking-tight" style={{ color: colors.text.primary }}>
                {t('auth.createAccount')}
            </Text>
            <Text className="text-base text-center max-w-xs" style={{ color: colors.text.secondary }}>
                {t('auth.registerSubtitle')}
            </Text>
        </View>
    );

    // Desktop Layout
    if (isDesktop) {
        return (
            <View className="flex-1 flex-row" style={{ backgroundColor: colors.bg.primary }}>
                {/* Left Side FORM */}
                <View
                    className="w-[550px] border-r flex justify-center shadow-2xl relative z-10"
                    style={{
                        backgroundColor: isDark ? 'rgba(15, 23, 42, 0.5)' : 'rgba(255, 255, 255, 0.8)',
                        borderColor: colors.border.subtle,
                        backdropFilter: 'blur(20px)',
                    } as any}
                >
                    <View className="w-full max-w-sm mx-auto p-12">
                        <Header />

                        <View className="space-y-4">
                            <View className="space-y-2">
                                <Text className="text-sm font-medium ml-1" style={{ color: colors.text.secondary }}>{t('auth.name')}</Text>
                                <View className="flex-row items-center rounded-xl border overflow-hidden transition-all duration-300"
                                    style={{
                                        borderColor: fieldErrors.name ? colors.status.error : colors.border.default,
                                        backgroundColor: isDark ? 'rgba(30, 41, 59, 0.5)' : 'rgba(241, 245, 249, 0.5)'
                                    }}>
                                    <View className="pl-4">
                                        <User size={20} color={getIconColor('name')} />
                                    </View>
                                    <TextInput
                                        className="flex-1 py-4 px-3 outline-none text-base"
                                        style={{ color: colors.text.primary }}
                                        placeholder={t('auth.namePlaceholder')}
                                        placeholderTextColor={colors.text.muted}
                                        value={name}
                                        onChangeText={handleNameChange}
                                        onBlur={() => setTouched(prev => ({ ...prev, name: true }))}
                                    />
                                </View>
                                {fieldErrors.name && <Text className="text-red-400 text-xs ml-1">{fieldErrors.name}</Text>}
                            </View>

                            <View className="space-y-2">
                                <Text className="text-sm font-medium ml-1" style={{ color: colors.text.secondary }}>{t('auth.email')}</Text>
                                <View className="flex-row items-center rounded-xl border overflow-hidden transition-all duration-300"
                                    style={{
                                        borderColor: fieldErrors.email ? colors.status.error : colors.border.default,
                                        backgroundColor: isDark ? 'rgba(30, 41, 59, 0.5)' : 'rgba(241, 245, 249, 0.5)'
                                    }}>
                                    <View className="pl-4">
                                        <Mail size={20} color={getIconColor('email')} />
                                    </View>
                                    <TextInput
                                        className="flex-1 py-4 px-3 outline-none text-base"
                                        style={{ color: colors.text.primary }}
                                        placeholder={t('auth.emailPlaceholder')}
                                        placeholderTextColor={colors.text.muted}
                                        value={email}
                                        onChangeText={handleEmailChange}
                                        onBlur={() => setTouched(prev => ({ ...prev, email: true }))}
                                        keyboardType="email-address"
                                        autoCapitalize="none"
                                    />
                                </View>
                                {fieldErrors.email && <Text className="text-red-400 text-xs ml-1">{fieldErrors.email}</Text>}
                            </View>

                            <View className="space-y-2">
                                <Text className="text-sm font-medium ml-1" style={{ color: colors.text.secondary }}>{t('auth.password')}</Text>
                                <View className="flex-row items-center rounded-xl border overflow-hidden transition-all duration-300"
                                    style={{
                                        borderColor: fieldErrors.password ? colors.status.error : colors.border.default,
                                        backgroundColor: isDark ? 'rgba(30, 41, 59, 0.5)' : 'rgba(241, 245, 249, 0.5)'
                                    }}>
                                    <View className="pl-4">
                                        <Lock size={20} color={getIconColor('password')} />
                                    </View>
                                    <TextInput
                                        className="flex-1 py-4 px-3 outline-none text-base"
                                        style={{ color: colors.text.primary }}
                                        placeholder={t('auth.passwordPlaceholder')}
                                        placeholderTextColor={colors.text.muted}
                                        value={password}
                                        onChangeText={handlePasswordChange}
                                        onBlur={() => setTouched(prev => ({ ...prev, password: true }))}
                                        secureTextEntry={!showPassword}
                                    />
                                    <TouchableOpacity onPress={() => setShowPassword(!showPassword)} className="pr-4">
                                        {showPassword ? <EyeOff size={20} color={colors.text.muted} /> : <Eye size={20} color={colors.text.muted} />}
                                    </TouchableOpacity>
                                </View>
                                {fieldErrors.password && <Text className="text-red-400 text-xs ml-1">{fieldErrors.password}</Text>}
                            </View>

                            <View className="space-y-2">
                                <Text className="text-sm font-medium ml-1" style={{ color: colors.text.secondary }}>{t('auth.confirmPassword')}</Text>
                                <View className="flex-row items-center rounded-xl border overflow-hidden transition-all duration-300"
                                    style={{
                                        borderColor: fieldErrors.confirmPassword ? colors.status.error : colors.border.default,
                                        backgroundColor: isDark ? 'rgba(30, 41, 59, 0.5)' : 'rgba(241, 245, 249, 0.5)'
                                    }}>
                                    <View className="pl-4">
                                        <CheckCircle size={20} color={getIconColor('confirmPassword')} />
                                    </View>
                                    <TextInput
                                        className="flex-1 py-4 px-3 outline-none text-base"
                                        style={{ color: colors.text.primary }}
                                        placeholder={t('auth.confirmPlaceholder')}
                                        placeholderTextColor={colors.text.muted}
                                        value={confirmPassword}
                                        onChangeText={handleConfirmPasswordChange}
                                        onBlur={() => setTouched(prev => ({ ...prev, confirmPassword: true }))}
                                        secureTextEntry={!showConfirmPassword}
                                    />
                                    <TouchableOpacity onPress={() => setShowConfirmPassword(!showConfirmPassword)} className="pr-4">
                                        {showConfirmPassword ? <EyeOff size={20} color={colors.text.muted} /> : <Eye size={20} color={colors.text.muted} />}
                                    </TouchableOpacity>
                                </View>
                                {fieldErrors.confirmPassword && <Text className="text-red-400 text-xs ml-1">{fieldErrors.confirmPassword}</Text>}
                            </View>

                            {errorMessage && (
                                <View
                                    className="border rounded-xl p-4 flex-row items-center justify-center"
                                    style={{ borderColor: 'rgba(239, 68, 68, 0.3)', backgroundColor: 'rgba(239, 68, 68, 0.1)' }}
                                >
                                    <AlertCircle size={18} color={colors.status.error} />
                                    <Text className="ml-2 text-sm text-center" style={{ color: colors.status.error }}>{errorMessage}</Text>
                                </View>
                            )}

                            <TouchableOpacity
                                onPress={handleRegister}
                                disabled={localLoading}
                                className="mt-4 rounded-xl overflow-hidden shadow-lg group"
                                style={{
                                    backgroundColor: colors.accent.primary,
                                    opacity: localLoading ? 0.7 : 1,
                                } as any}
                            >
                                <View className="py-4 items-center justify-center flex-row relative z-10">
                                    {localLoading ? (
                                        <ActivityIndicator color="white" />
                                    ) : (
                                        <>
                                            <Text className="text-white font-bold text-lg tracking-wide mr-2">
                                                {t('auth.register')}
                                            </Text>
                                            <ArrowRight size={20} color="white" />
                                        </>
                                    )}
                                </View>
                            </TouchableOpacity>

                            <View className="flex-row justify-center mt-6 items-center gap-2">
                                <Text style={{ color: colors.text.secondary }}>{t('auth.hasAccount')}</Text>
                                <Link href="/(auth)/login" asChild>
                                    <TouchableOpacity>
                                        <Text className="font-semibold transition-colors" style={{ color: colors.accent.primary }}>
                                            {t('auth.login')}
                                        </Text>
                                    </TouchableOpacity>
                                </Link>
                            </View>
                        </View>
                    </View>
                </View>

                {/* Right Side Visuals */}
                <View
                    className="flex-1 relative overflow-hidden items-center justify-center"
                    style={{ backgroundColor: colors.bg.secondary }}
                >
                    <View className="absolute inset-0">
                        {isDark && (
                            <>
                                <View className="absolute bottom-[-20%] right-[-10%] w-[900px] h-[900px] rounded-full opacity-20 bg-purple-600 blur-[120px]" />
                                <View className="absolute top-[-20%] left-[-10%] w-[700px] h-[700px] rounded-full opacity-10 bg-pink-600 blur-[100px]" />
                            </>
                        )}
                        {!isDark && (
                            <>
                                <View className="absolute bottom-[-20%] right-[-10%] w-[900px] h-[900px] rounded-full opacity-20 bg-blue-400 blur-[120px]" />
                                <View className="absolute top-[-20%] left-[-10%] w-[700px] h-[700px] rounded-full opacity-10 bg-indigo-400 blur-[100px]" />
                            </>
                        )}
                    </View>

                    <View className="relative z-10 p-20 w-full max-w-2xl">
                        <View className="mb-12">
                            <Text className="text-5xl font-bold mb-6 leading-tight" style={{ color: colors.text.primary }}>
                                {t('auth.marketing.title')}
                            </Text>
                            <Text className="text-xl leading-relaxed" style={{ color: colors.text.secondary }}>
                                {t('auth.marketing.subtitle')}
                            </Text>
                        </View>

                        <View className="space-y-6">
                            {[
                                { title: t('auth.marketing.feature1.title'), desc: t('auth.marketing.feature1.desc'), icon: MessageSquare },
                                { title: t('auth.marketing.feature2.title'), desc: t('auth.marketing.feature2.desc'), icon: Plane },
                                { title: t('auth.marketing.feature3.title'), desc: t('auth.marketing.feature3.desc'), icon: ImageIcon },
                            ].map((feature, i) => (
                                <View key={i}
                                    className="flex-row items-center p-4 rounded-2xl border backdrop-blur-md"
                                    style={{
                                        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.05)' : 'rgba(255, 255, 255, 0.6)',
                                        borderColor: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(0, 0, 0, 0.05)'
                                    }}>
                                    <View
                                        className="w-12 h-12 rounded-full items-center justify-center mr-4 border"
                                        style={{
                                            backgroundColor: colors.accent.muted,
                                            borderColor: colors.border.subtle
                                        }}
                                    >
                                        <feature.icon size={24} color={colors.accent.primary} />
                                    </View>
                                    <View>
                                        <Text className="font-semibold text-lg" style={{ color: colors.text.primary }}>{feature.title}</Text>
                                        <Text style={{ color: colors.text.secondary }}>{feature.desc}</Text>
                                    </View>
                                </View>
                            ))}
                        </View>
                    </View>
                </View>
            </View>
        );
    }

    // Mobile/Tablet
    return (
        <View className="flex-1" style={{ backgroundColor: colors.bg.primary }}>
            <View className="absolute inset-0 overflow-hidden pointer-events-none">
                {isDark ? (
                    <>
                        <View className="absolute top-[-20%] left-[-30%] w-[500px] h-[500px] rounded-full bg-purple-600/20 blur-[80px]" />
                        <View className="absolute bottom-[-10%] right-[-20%] w-[400px] h-[400px] rounded-full bg-pink-600/10 blur-[80px]" />
                    </>
                ) : (
                    <>
                        <View className="absolute top-[-20%] left-[-30%] w-[500px] h-[500px] rounded-full bg-blue-400/10 blur-[80px]" />
                        <View className="absolute bottom-[-10%] right-[-20%] w-[400px] h-[400px] rounded-full bg-indigo-400/10 blur-[80px]" />
                    </>
                )}
            </View>

            <KeyboardAvoidingView
                behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
                className="flex-1"
            >
                <ScrollView
                    contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', padding: 24 }}
                    className="flex-1"
                >
                    <View
                        className="w-full max-w-[400px] mx-auto p-8 rounded-[2rem] border shadow-2xl"
                        style={{
                            backgroundColor: isDark ? 'rgba(15, 23, 42, 0.6)' : 'rgba(255, 255, 255, 0.8)',
                            borderColor: colors.border.subtle,
                            backdropFilter: 'blur(20px)',
                        } as any}
                    >
                        <Header />

                        <View className="space-y-4">
                            <View className="space-y-2">
                                <Text className="text-sm font-medium ml-1" style={{ color: colors.text.secondary }}>{t('auth.name')}</Text>
                                <View className="flex-row items-center rounded-xl border"
                                    style={{
                                        borderColor: fieldErrors.name ? colors.status.error : colors.border.default,
                                        backgroundColor: isDark ? 'rgba(30, 41, 59, 0.5)' : 'rgba(241, 245, 249, 0.5)'
                                    }}>
                                    <View className="pl-4">
                                        <User size={20} color={getIconColor('name')} />
                                    </View>
                                    <TextInput
                                        className="flex-1 py-4 px-3 text-base"
                                        style={{ color: colors.text.primary }}
                                        placeholder={t('auth.namePlaceholder')}
                                        placeholderTextColor={colors.text.muted}
                                        value={name}
                                        onChangeText={handleNameChange}
                                        onBlur={() => setTouched(prev => ({ ...prev, name: true }))}
                                    />
                                </View>
                                {fieldErrors.name && <Text className="text-red-400 text-xs ml-1">{fieldErrors.name}</Text>}
                            </View>

                            <View className="space-y-2">
                                <Text className="text-sm font-medium ml-1" style={{ color: colors.text.secondary }}>{t('auth.email')}</Text>
                                <View className="flex-row items-center rounded-xl border"
                                    style={{
                                        borderColor: fieldErrors.email ? colors.status.error : colors.border.default,
                                        backgroundColor: isDark ? 'rgba(30, 41, 59, 0.5)' : 'rgba(241, 245, 249, 0.5)'
                                    }}>
                                    <View className="pl-4">
                                        <Mail size={20} color={getIconColor('email')} />
                                    </View>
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
                                    />
                                </View>
                                {fieldErrors.email && <Text className="text-red-400 text-xs ml-1">{fieldErrors.email}</Text>}
                            </View>

                            <View className="space-y-2">
                                <Text className="text-sm font-medium ml-1" style={{ color: colors.text.secondary }}>{t('auth.password')}</Text>
                                <View className="flex-row items-center rounded-xl border"
                                    style={{
                                        borderColor: fieldErrors.password ? colors.status.error : colors.border.default,
                                        backgroundColor: isDark ? 'rgba(30, 41, 59, 0.5)' : 'rgba(241, 245, 249, 0.5)'
                                    }}>
                                    <View className="pl-4">
                                        <Lock size={20} color={getIconColor('password')} />
                                    </View>
                                    <TextInput
                                        className="flex-1 py-4 px-3 text-base"
                                        style={{ color: colors.text.primary }}
                                        placeholder={t('auth.passwordPlaceholder')}
                                        placeholderTextColor={colors.text.muted}
                                        value={password}
                                        onChangeText={handlePasswordChange}
                                        onBlur={() => setTouched(prev => ({ ...prev, password: true }))}
                                        secureTextEntry={!showPassword}
                                    />
                                    <TouchableOpacity onPress={() => setShowPassword(!showPassword)} className="pr-4 py-2">
                                        {showPassword ? <EyeOff size={20} color={colors.text.muted} /> : <Eye size={20} color={colors.text.muted} />}
                                    </TouchableOpacity>
                                </View>
                                {fieldErrors.password && <Text className="text-red-400 text-xs ml-1">{fieldErrors.password}</Text>}
                            </View>

                            <View className="space-y-2">
                                <Text className="text-sm font-medium ml-1" style={{ color: colors.text.secondary }}>{t('auth.confirmPassword')}</Text>
                                <View className="flex-row items-center rounded-xl border"
                                    style={{
                                        borderColor: fieldErrors.confirmPassword ? colors.status.error : colors.border.default,
                                        backgroundColor: isDark ? 'rgba(30, 41, 59, 0.5)' : 'rgba(241, 245, 249, 0.5)'
                                    }}>
                                    <View className="pl-4">
                                        <CheckCircle size={20} color={getIconColor('confirmPassword')} />
                                    </View>
                                    <TextInput
                                        className="flex-1 py-4 px-3 text-base"
                                        style={{ color: colors.text.primary }}
                                        placeholder={t('auth.confirmPlaceholder')}
                                        placeholderTextColor={colors.text.muted}
                                        value={confirmPassword}
                                        onChangeText={handleConfirmPasswordChange}
                                        onBlur={() => setTouched(prev => ({ ...prev, confirmPassword: true }))}
                                        secureTextEntry={!showConfirmPassword}
                                    />
                                    <TouchableOpacity onPress={() => setShowConfirmPassword(!showConfirmPassword)} className="pr-4 py-2">
                                        {showConfirmPassword ? <EyeOff size={20} color={colors.text.muted} /> : <Eye size={20} color={colors.text.muted} />}
                                    </TouchableOpacity>
                                </View>
                                {fieldErrors.confirmPassword && <Text className="text-red-400 text-xs ml-1">{fieldErrors.confirmPassword}</Text>}
                            </View>

                            {errorMessage && (
                                <View
                                    className="border rounded-xl p-4 flex-row items-center justify-center"
                                    style={{ borderColor: 'rgba(239, 68, 68, 0.3)', backgroundColor: 'rgba(239, 68, 68, 0.1)' }}
                                >
                                    <AlertCircle size={18} color={colors.status.error} />
                                    <Text className="ml-2 text-sm text-center" style={{ color: colors.status.error }}>{errorMessage}</Text>
                                </View>
                            )}

                            <TouchableOpacity
                                onPress={handleRegister}
                                disabled={localLoading}
                                className="mt-4 rounded-xl overflow-hidden shadow-lg"
                                style={{
                                    backgroundColor: colors.accent.primary,
                                    opacity: localLoading ? 0.7 : 1,
                                } as any}
                            >
                                <View className="py-4 items-center justify-center flex-row">
                                    {localLoading ? (
                                        <ActivityIndicator color="white" />
                                    ) : (
                                        <>
                                            <Text className="text-white font-bold text-lg mr-2">
                                                {t('auth.register')}
                                            </Text>
                                            <ArrowRight size={20} color="white" />
                                        </>
                                    )}
                                </View>
                            </TouchableOpacity>

                            <View className="flex-row justify-center mt-6 items-center gap-2">
                                <Text style={{ color: colors.text.secondary }}>{t('auth.hasAccount')}</Text>
                                <Link href="/(auth)/login" asChild>
                                    <TouchableOpacity>
                                        <Text className="font-semibold" style={{ color: colors.accent.primary }}>
                                            {t('auth.login')}
                                        </Text>
                                    </TouchableOpacity>
                                </Link>
                            </View>
                        </View>
                    </View>
                </ScrollView>
            </KeyboardAvoidingView>
        </View>
    );
}
