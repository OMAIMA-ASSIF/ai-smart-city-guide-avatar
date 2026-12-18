import React, { createContext, ReactNode, useCallback, useContext, useState } from 'react';
import { AlertType, CustomAlert } from './CustomAlert';

interface AlertButton {
    text: string;
    onPress?: () => void;
    style?: 'default' | 'cancel' | 'destructive';
}

interface AlertOptions {
    type?: AlertType;
    title: string;
    message?: string;
    buttons?: AlertButton[];
}

interface AlertContextType {
    show: (options: AlertOptions) => void;
    success: (title: string, message?: string) => void;
    error: (title: string, message?: string) => void;
    warning: (title: string, message?: string) => void;
    info: (title: string, message?: string) => void;
    confirm: (
        title: string,
        message: string,
        onConfirm: () => void,
        onCancel?: () => void
    ) => void;
}

const AlertContext = createContext<AlertContextType | null>(null);

interface AlertProviderProps {
    children: ReactNode;
}

export function AlertProvider({ children }: AlertProviderProps) {
    const [visible, setVisible] = useState(false);
    const [alertOptions, setAlertOptions] = useState<AlertOptions>({
        title: '',
    });

    const show = useCallback((options: AlertOptions) => {
        setAlertOptions(options);
        setVisible(true);
    }, []);

    const success = useCallback((title: string, message?: string) => {
        show({ type: 'success', title, message, buttons: [{ text: 'OK' }] });
    }, [show]);

    const error = useCallback((title: string, message?: string) => {
        show({ type: 'error', title, message, buttons: [{ text: 'OK' }] });
    }, [show]);

    const warning = useCallback((title: string, message?: string) => {
        show({ type: 'warning', title, message, buttons: [{ text: 'OK' }] });
    }, [show]);

    const info = useCallback((title: string, message?: string) => {
        show({ type: 'info', title, message, buttons: [{ text: 'OK' }] });
    }, [show]);

    const confirm = useCallback(
        (
            title: string,
            message: string,
            onConfirm: () => void,
            onCancel?: () => void
        ) => {
            show({
                type: 'confirm',
                title,
                message,
                buttons: [
                    { text: 'Annuler', style: 'cancel', onPress: onCancel },
                    { text: 'Confirmer', style: 'default', onPress: onConfirm },
                ],
            });
        },
        [show]
    );

    const handleClose = useCallback(() => {
        setVisible(false);
    }, []);

    return (
        <AlertContext.Provider
            value={{ show, success, error, warning, info, confirm }}
        >
            {children}
            <CustomAlert
                visible={visible}
                type={alertOptions.type}
                title={alertOptions.title}
                message={alertOptions.message}
                buttons={alertOptions.buttons}
                onClose={handleClose}
            />
        </AlertContext.Provider>
    );
}

export function useAlert(): AlertContextType {
    const context = useContext(AlertContext);
    if (!context) {
        throw new Error('useAlert must be used within an AlertProvider');
    }
    return context;
}

export default useAlert;
