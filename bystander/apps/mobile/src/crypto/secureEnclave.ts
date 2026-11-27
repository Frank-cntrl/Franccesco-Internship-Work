import { NativeModules } from 'react-native';

const { SecureEnclave } = NativeModules as {
  SecureEnclave: {
    generateKey(): Promise<DeviceKey>;
    getKey(): Promise<DeviceKey | null>;
    deleteKey(): Promise<void>;
  };
};

export type KeyBackend = 'secure-enclave';

export type DeviceKey = {
  backend: KeyBackend;
  keyId: string;
  publicKey: string;
};

export async function generateKey(): Promise<DeviceKey> {
  return SecureEnclave.generateKey();
}

export async function getKey(): Promise<DeviceKey | null> {
  return SecureEnclave.getKey();
}

export async function deleteKey(): Promise<void> {
  return SecureEnclave.deleteKey();
}
