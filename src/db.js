// IndexedDB Database Service for Parking Receipts
// Provides much larger storage capacity than localStorage (typically 50% of disk space)

const DB_NAME = 'ParkingReceiptsDB';
const DB_VERSION = 1;
const STORE_NAME = 'receipts';

class ParkingDB {
  constructor() {
    this.db = null;
  }

  // Initialize database
  async init() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onerror = () => {
        console.error('IndexedDB error:', request.error);
        reject(request.error);
      };

      request.onsuccess = () => {
        this.db = request.result;
        resolve(this.db);
      };

      request.onupgradeneeded = (event) => {
        const db = event.target.result;
        
        // Create object store if it doesn't exist
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const objectStore = db.createObjectStore(STORE_NAME, {
            keyPath: 'id',
            autoIncrement: true
          });
          
          // Create indexes for faster queries
          objectStore.createIndex('date', 'date', { unique: false });
          objectStore.createIndex('cost', 'cost', { unique: false });
          objectStore.createIndex('createdAt', 'createdAt', { unique: false });
        }
      };
    });
  }

  // Ensure database is initialized
  async ensureDB() {
    if (!this.db) {
      await this.init();
    }
    return this.db;
  }

  // Get all receipts
  async getAllReceipts() {
    try {
      await this.ensureDB();
      return new Promise((resolve, reject) => {
        const transaction = this.db.transaction([STORE_NAME], 'readonly');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.getAll();

        request.onsuccess = () => {
          const receipts = request.result;
          // Sort by date
          receipts.sort((a, b) => {
            const d1 = new Date(a.date);
            const d2 = new Date(b.date);
            return d1 - d2;
          });
          resolve(receipts);
        };

        request.onerror = () => {
          reject(request.error);
        };
      });
    } catch (error) {
      console.error('Error getting receipts:', error);
      return [];
    }
  }

  // Add a receipt
  async addReceipt(receipt) {
    try {
      await this.ensureDB();
      return new Promise((resolve, reject) => {
        const transaction = this.db.transaction([STORE_NAME], 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        
        const receiptData = {
          ...receipt,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };

        const request = store.add(receiptData);

        request.onsuccess = () => {
          resolve(request.result);
        };

        request.onerror = () => {
          reject(request.error);
        };
      });
    } catch (error) {
      console.error('Error adding receipt:', error);
      throw error;
    }
  }

  // Update a receipt
  async updateReceipt(id, updates) {
    try {
      await this.ensureDB();
      return new Promise((resolve, reject) => {
        const transaction = this.db.transaction([STORE_NAME], 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        
        const getRequest = store.get(id);
        
        getRequest.onsuccess = () => {
          const receipt = getRequest.result;
          if (!receipt) {
            reject(new Error('Receipt not found'));
            return;
          }

          const updatedReceipt = {
            ...receipt,
            ...updates,
            updatedAt: new Date().toISOString()
          };

          const putRequest = store.put(updatedReceipt);
          
          putRequest.onsuccess = () => {
            resolve(putRequest.result);
          };

          putRequest.onerror = () => {
            reject(putRequest.error);
          };
        };

        getRequest.onerror = () => {
          reject(getRequest.error);
        };
      });
    } catch (error) {
      console.error('Error updating receipt:', error);
      throw error;
    }
  }

  // Delete a receipt
  async deleteReceipt(id) {
    try {
      await this.ensureDB();
      return new Promise((resolve, reject) => {
        const transaction = this.db.transaction([STORE_NAME], 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.delete(id);

        request.onsuccess = () => {
          resolve();
        };

        request.onerror = () => {
          reject(request.error);
        };
      });
    } catch (error) {
      console.error('Error deleting receipt:', error);
      throw error;
    }
  }

  // Clear all receipts
  async clearAll() {
    try {
      await this.ensureDB();
      return new Promise((resolve, reject) => {
        const transaction = this.db.transaction([STORE_NAME], 'readwrite');
        const store = transaction.objectStore(STORE_NAME);
        const request = store.clear();

        request.onsuccess = () => {
          resolve();
        };

        request.onerror = () => {
          reject(request.error);
        };
      });
    } catch (error) {
      console.error('Error clearing receipts:', error);
      throw error;
    }
  }

  // Get storage usage estimate
  async getStorageInfo() {
    try {
      await this.ensureDB();
      const receipts = await this.getAllReceipts();
      
      let totalSize = 0;
      receipts.forEach(receipt => {
        // Estimate size (rough calculation)
        totalSize += JSON.stringify(receipt).length;
        if (receipt.image) {
          // Base64 images are ~33% larger than binary
          totalSize += receipt.image.length * 0.75;
        }
      });

      // Get quota estimate (browsers typically allow 50% of disk space)
      const estimate = await navigator.storage?.estimate?.() || {};
      const quota = estimate.quota || (5 * 1024 * 1024 * 1024); // Default to 5GB
      const usage = estimate.usage || totalSize;

      return {
        used: totalSize,
        quota: quota,
        percentage: ((usage / quota) * 100).toFixed(2),
        count: receipts.length
      };
    } catch (error) {
      console.error('Error getting storage info:', error);
      return {
        used: 0,
        quota: 0,
        percentage: '0',
        count: 0
      };
    }
  }

  // Migrate data from localStorage (one-time migration)
  async migrateFromLocalStorage() {
    try {
      const localData = localStorage.getItem('parkingData');
      if (!localData) {
        return { migrated: 0, message: 'No localStorage data to migrate' };
      }

      const receipts = JSON.parse(localData);
      if (!Array.isArray(receipts) || receipts.length === 0) {
        return { migrated: 0, message: 'No receipts to migrate' };
      }

      // Check if we already have data in IndexedDB
      const existingReceipts = await this.getAllReceipts();
      if (existingReceipts.length > 0) {
        return { migrated: 0, message: 'IndexedDB already has data, skipping migration' };
      }

      // Add all receipts
      let migrated = 0;
      for (const receipt of receipts) {
        try {
          await this.addReceipt(receipt);
          migrated++;
        } catch (error) {
          console.error('Error migrating receipt:', error);
        }
      }

      // Clear localStorage after successful migration
      if (migrated > 0) {
        localStorage.removeItem('parkingData');
      }

      return { migrated, message: `Successfully migrated ${migrated} receipts` };
    } catch (error) {
      console.error('Migration error:', error);
      return { migrated: 0, message: `Migration failed: ${error.message}` };
    }
  }
}

// Export singleton instance
const parkingDB = new ParkingDB();
export default parkingDB;

