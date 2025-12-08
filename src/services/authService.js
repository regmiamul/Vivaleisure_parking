// Authentication Service - Custom Auth with Supabase
import supabase, { TABLES } from '../config/supabase';
import bcrypt from 'bcryptjs';

// ⚠️ SECURITY WARNING: 
// Password hashing on client-side is NOT secure for production!
// This is for demo/development only.
// For production, use:
// 1. Supabase Edge Functions (recommended)
// 2. Your own backend API
// 3. Supabase Auth (built-in authentication)

class AuthService {
  // Register new user (admin only)
  async registerUser(email, name, password, role = 'user', username = null) {
    try {
      // Hash password (in production, do this server-side!)
      const passwordHash = await this.hashPassword(password);
      
      // Generate username from email if not provided
      const finalUsername = username || email.toLowerCase().trim().split('@')[0];
      
      const { data, error } = await supabase
        .from(TABLES.USERS)
        .insert([
          {
            email: email.toLowerCase().trim(),
            name: name.trim(),
            username: finalUsername.toLowerCase().trim(),
            password_hash: passwordHash,
            role: role,
            is_active: true,
          }
        ])
        .select()
        .single();

      if (error) throw error;
      return { success: true, user: data };
    } catch (error) {
      console.error('Registration error:', error);
      return { success: false, error: error.message };
    }
  }

  // Login user (by username)
  async login(username, password) {
    try {
      // Get user by username
      const { data: user, error: fetchError } = await supabase
        .from(TABLES.USERS)
        .select('*')
        .eq('username', username.toLowerCase().trim())
        .single();

      if (fetchError || !user) {
        return { success: false, error: 'Invalid username or password' };
      }

      // Check if user is active
      if (!user.is_active) {
        return { success: false, error: 'Account is deactivated' };
      }

      // Verify password
      const isValid = await this.verifyPassword(password, user.password_hash);
      if (!isValid) {
        return { success: false, error: 'Invalid username or password' };
      }

      // Update last login
      await supabase
        .from(TABLES.USERS)
        .update({ last_login: new Date().toISOString() })
        .eq('id', user.id);

      // Store user in localStorage (in production, use secure tokens)
      localStorage.setItem('parking_user', JSON.stringify({
        id: user.id,
        email: user.email,
        name: user.name,
        role: user.role,
      }));

      return { success: true, user };
    } catch (error) {
      console.error('Login error:', error);
      return { success: false, error: error.message };
    }
  }

  // Logout
  logout() {
    localStorage.removeItem('parking_user');
    return { success: true };
  }

  // Get current user
  getCurrentUser() {
    try {
      const userStr = localStorage.getItem('parking_user');
      return userStr ? JSON.parse(userStr) : null;
    } catch {
      return null;
    }
  }

  // Check if user is admin
  isAdmin() {
    const user = this.getCurrentUser();
    return user?.role === 'admin';
  }

  // Check if user is authenticated
  isAuthenticated() {
    return this.getCurrentUser() !== null;
  }

  // Hash password (client-side - for demo only!)
  async hashPassword(password) {
    // Using bcryptjs for client-side hashing
    // In production, this should be done server-side!
    const saltRounds = 10;
    return await bcrypt.hash(password, saltRounds);
  }

  // Verify password
  async verifyPassword(password, hash) {
    return await bcrypt.compare(password, hash);
  }

  // Update user password
  async updatePassword(userId, newPassword) {
    try {
      const passwordHash = await this.hashPassword(newPassword);
      const { error } = await supabase
        .from(TABLES.USERS)
        .update({ password_hash: passwordHash })
        .eq('id', userId);

      if (error) throw error;
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  // Get all users (admin only)
  async getAllUsers() {
    try {
      const { data, error } = await supabase
        .from(TABLES.USERS)
        .select('*')
        .order('created_at', { ascending: false });

      if (error) throw error;
      return { success: true, users: data };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  // Update user (admin only)
  async updateUser(userId, updates) {
    try {
      const { data, error } = await supabase
        .from(TABLES.USERS)
        .update(updates)
        .eq('id', userId)
        .select()
        .single();

      if (error) throw error;
      return { success: true, user: data };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }

  // Delete user (admin only)
  async deleteUser(userId) {
    try {
      const { error } = await supabase
        .from(TABLES.USERS)
        .delete()
        .eq('id', userId);

      if (error) throw error;
      return { success: true };
    } catch (error) {
      return { success: false, error: error.message };
    }
  }
}

export default new AuthService();

