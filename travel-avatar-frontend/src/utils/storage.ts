import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * Storage Wrapper
 * Uses SecureStore on mobile and localStorage on web
 */

const isWeb = Platform.OS === 'web';

/**
 * Get item from storage
 */
export async function getItemAsync(key: string): Promise<string | null> {
    if (isWeb) {
        try {
            return localStorage.getItem(key);
        } catch (error) {
            console.error('localStorage getItem error:', error);
            return null;
        }
    }
    return SecureStore.getItemAsync(key);
}

/**
 * Set item in storage
 */
export async function setItemAsync(key: string, value: string): Promise<void> {
    if (isWeb) {
        try {
            localStorage.setItem(key, value);
        } catch (error) {
            console.error('localStorage setItem error:', error);
        }
        return;
    }
    return SecureStore.setItemAsync(key, value);
}

/**
 * Delete item from storage
 */
export async function deleteItemAsync(key: string): Promise<void> {
    if (isWeb) {
        try {
            localStorage.removeItem(key);
        } catch (error) {
            console.error('localStorage removeItem error:', error);
        }
        return;
    }
    return SecureStore.deleteItemAsync(key);
}

// Export as default object for easy import
export default {
    getItemAsync,
    setItemAsync,
    deleteItemAsync,
};
