export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type UserRole = "owner" | "admin" | "engineer" | "artist";
export type BookingStatus = "pending" | "confirmed" | "in_progress" | "completed" | "cancelled";
export type ProjectStatus =
  | "in-progress"
  | "mixing"
  | "mastering"
  | "delivered"
  | "on-hold";
export type InvoiceStatus = "unpaid" | "partially_paid" | "paid" | "refunded" | "cancelled";
export type AccessRequestStatus = "pending" | "approved" | "rejected" | "revoked";
export type InteractionType = "call" | "meeting" | "whatsapp" | "email" | "note";
export type DeliveryStatus = "queued" | "sent" | "failed" | "opened_fallback";
export type CommunicationProvider = "resend" | "whatsapp_cloud" | "whatsapp_web";
export type PaymentMethod = "cash" | "upi" | "bank_transfer" | "razorpay";
export type PaymentProvider = "manual" | "razorpay";
export type PaymentStatus = "pending" | "captured" | "failed" | "refunded";

export interface Database {
  public: {
    Tables: {
      studios: {
        Row: {
          id: string;
          name: string;
          slug: string;
          timezone: string;
          opening_hour: number;
          closing_hour: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          timezone?: string;
          opening_hour?: number;
          closing_hour?: number;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          name?: string;
          slug?: string;
          timezone?: string;
          opening_hour?: number;
          closing_hour?: number;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      studio_memberships: {
        Row: {
          id: string;
          studio_id: string;
          user_id: string;
          role: UserRole;
          created_at: string;
        };
        Insert: {
          id?: string;
          studio_id: string;
          user_id: string;
          role?: UserRole;
          created_at?: string;
        };
        Update: {
          id?: string;
          studio_id?: string;
          user_id?: string;
          role?: UserRole;
          created_at?: string;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          full_name: string | null;
          avatar_url: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          full_name?: string | null;
          avatar_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          full_name?: string | null;
          avatar_url?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      rooms: {
        Row: {
          id: string;
          studio_id: string;
          name: string;
          description: string | null;
          hourly_rate: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          studio_id: string;
          name: string;
          description?: string | null;
          hourly_rate?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          studio_id?: string;
          name?: string;
          description?: string | null;
          hourly_rate?: number | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      artists: {
        Row: {
          id: string;
          studio_id: string;
          profile_id: string | null;
          name: string;
          genre: string | null;
          email: string | null;
          phone: string | null;
          status: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          studio_id: string;
          profile_id?: string | null;
          name: string;
          genre?: string | null;
          email?: string | null;
          phone?: string | null;
          status?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          studio_id?: string;
          profile_id?: string | null;
          name?: string;
          genre?: string | null;
          email?: string | null;
          phone?: string | null;
          status?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      bookings: {
        Row: {
          id: string;
          studio_id: string;
          room_id: string;
          artist_id: string;
          start_time: string;
          end_time: string;
          status: BookingStatus;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          studio_id: string;
          room_id: string;
          artist_id: string;
          start_time: string;
          end_time: string;
          status?: BookingStatus;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          studio_id?: string;
          room_id?: string;
          artist_id?: string;
          start_time?: string;
          end_time?: string;
          status?: BookingStatus;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      projects: {
        Row: {
          id: string;
          studio_id: string;
          artist_id: string;
          title: string;
          type: string | null;
          progress: number | null;
          tracks: number | null;
          deadline: string | null;
          status: ProjectStatus | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          studio_id: string;
          artist_id: string;
          title: string;
          type?: string | null;
          progress?: number | null;
          tracks?: number | null;
          deadline?: string | null;
          status?: ProjectStatus | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          studio_id?: string;
          artist_id?: string;
          title?: string;
          type?: string | null;
          progress?: number | null;
          tracks?: number | null;
          deadline?: string | null;
          status?: ProjectStatus | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      invoices: {
        Row: {
          id: string;
          studio_id: string;
          booking_id: string | null;
          booking_studio_id: string | null;
          artist_id: string;
          amount: number;
          amount_paid: number;
          status: InvoiceStatus;
          due_date: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          studio_id: string;
          booking_id?: string | null;
          booking_studio_id?: string | null;
          artist_id: string;
          amount: number;
          amount_paid?: number;
          status?: InvoiceStatus;
          due_date?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          studio_id?: string;
          booking_id?: string | null;
          booking_studio_id?: string | null;
          artist_id?: string;
          amount?: number;
          amount_paid?: number;
          status?: InvoiceStatus;
          due_date?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      payments: {
        Row: {
          id: string;
          studio_id: string;
          invoice_id: string;
          artist_id: string;
          amount: number;
          currency: string;
          method: PaymentMethod;
          provider: PaymentProvider;
          provider_order_id: string | null;
          provider_payment_id: string | null;
          reference: string | null;
          status: PaymentStatus;
          notes: string | null;
          recorded_by: string | null;
          paid_at: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          studio_id: string;
          invoice_id: string;
          artist_id: string;
          amount: number;
          currency?: string;
          method: PaymentMethod;
          provider?: PaymentProvider;
          provider_order_id?: string | null;
          provider_payment_id?: string | null;
          reference?: string | null;
          status?: PaymentStatus;
          notes?: string | null;
          recorded_by?: string | null;
          paid_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          studio_id?: string;
          invoice_id?: string;
          artist_id?: string;
          amount?: number;
          currency?: string;
          method?: PaymentMethod;
          provider?: PaymentProvider;
          provider_order_id?: string | null;
          provider_payment_id?: string | null;
          reference?: string | null;
          status?: PaymentStatus;
          notes?: string | null;
          recorded_by?: string | null;
          paid_at?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      studio_access_requests: {
        Row: {
          id: string;
          studio_id: string;
          user_id: string;
          artist_id: string | null;
          requested_artist_name: string;
          genre: string | null;
          phone: string | null;
          status: AccessRequestStatus;
          reviewed_by: string | null;
          reviewed_at: string | null;
          notes: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          studio_id: string;
          user_id: string;
          artist_id?: string | null;
          requested_artist_name: string;
          genre?: string | null;
          phone?: string | null;
          status?: AccessRequestStatus;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          studio_id?: string;
          user_id?: string;
          artist_id?: string | null;
          requested_artist_name?: string;
          genre?: string | null;
          phone?: string | null;
          status?: AccessRequestStatus;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          notes?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      audit_logs: {
        Row: {
          id: string;
          studio_id: string;
          user_id: string | null;
          action: string;
          entity_type: string;
          entity_id: string | null;
          details: Json | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          studio_id: string;
          user_id?: string | null;
          action: string;
          entity_type: string;
          entity_id?: string | null;
          details?: Json | null;
          created_at?: string;
        };
        Update: {
          id?: string;
          studio_id?: string;
          user_id?: string | null;
          action?: string;
          entity_type?: string;
          entity_id?: string | null;
          details?: Json | null;
          created_at?: string;
        };
        Relationships: [];
      };
      audio_analyses: {
        Row: {
          id: string;
          studio_id: string;
          project_id: string | null;
          file_name: string;
          file_size_bytes: number;
          file_hash_sha256: string | null;
          mime_type: string;
          duration_seconds: number;
          sample_rate: number;
          channel_count: number;
          sample_count_total: number;
          sample_peak_dbfs: number;
          true_peak_dbfs: number;
          broadband_rms_dbfs: number;
          crest_factor_db: number;
          near_full_scale_count: number;
          near_full_scale_ratio: number;
          near_full_scale_detected: boolean;
          clipping_event_count: number;
          clipping_detected: boolean;
          diagnostics_payload: Json;
          canonical_payload_sha256: string;
          storage_path: string | null;
          notes: string | null;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          studio_id: string;
          project_id?: string | null;
          file_name: string;
          file_size_bytes: number;
          file_hash_sha256?: string | null;
          mime_type: string;
          duration_seconds: number;
          sample_rate: number;
          channel_count: number;
          sample_count_total: number;
          sample_peak_dbfs: number;
          true_peak_dbfs: number;
          broadband_rms_dbfs: number;
          crest_factor_db: number;
          near_full_scale_count: number;
          near_full_scale_ratio: number;
          near_full_scale_detected: boolean;
          clipping_event_count: number;
          clipping_detected: boolean;
          diagnostics_payload: Json;
          canonical_payload_sha256: string;
          storage_path?: string | null;
          notes?: string | null;
          created_by: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          studio_id?: string;
          project_id?: string | null;
          file_name?: string;
          file_size_bytes?: number;
          file_hash_sha256?: string | null;
          mime_type?: string;
          duration_seconds?: number;
          sample_rate?: number;
          channel_count?: number;
          sample_count_total?: number;
          sample_peak_dbfs?: number;
          true_peak_dbfs?: number;
          broadband_rms_dbfs?: number;
          crest_factor_db?: number;
          near_full_scale_count?: number;
          near_full_scale_ratio?: number;
          near_full_scale_detected?: boolean;
          clipping_event_count?: number;
          clipping_detected?: boolean;
          diagnostics_payload?: Json;
          canonical_payload_sha256?: string;
          storage_path?: string | null;
          notes?: string | null;
          created_by?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      project_deliverables: {
        Row: {
          id: string;
          studio_id: string;
          project_id: string;
          file_name: string;
          deliverable_type: string;
          mime_type: string;
          file_size_bytes: number;
          storage_path: string;
          status: 'Ready' | 'In Review' | 'Approved';
          uploaded_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          studio_id: string;
          project_id: string;
          file_name: string;
          deliverable_type?: string;
          mime_type: string;
          file_size_bytes: number;
          storage_path: string;
          status?: 'Ready' | 'In Review' | 'Approved';
          uploaded_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          studio_id?: string;
          project_id?: string;
          file_name?: string;
          deliverable_type?: string;
          mime_type?: string;
          file_size_bytes?: number;
          storage_path?: string;
          status?: 'Ready' | 'In Review' | 'Approved';
          uploaded_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      artist_interactions: {
        Row: {
          id: string;
          studio_id: string;
          artist_id: string;
          interaction_type: InteractionType;
          notes: string;
          follow_up_date: string | null;
          subject: string | null;
          recipient: string | null;
          delivery_status: DeliveryStatus | null;
          provider: CommunicationProvider | null;
          provider_message_id: string | null;
          delivery_error: string | null;
          sent_at: string | null;
          idempotency_key: string | null;
          created_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          studio_id: string;
          artist_id: string;
          interaction_type: InteractionType;
          notes: string;
          follow_up_date?: string | null;
          subject?: string | null;
          recipient?: string | null;
          delivery_status?: DeliveryStatus | null;
          provider?: CommunicationProvider | null;
          provider_message_id?: string | null;
          delivery_error?: string | null;
          sent_at?: string | null;
          idempotency_key?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          id?: string;
          studio_id?: string;
          artist_id?: string;
          interaction_type?: InteractionType;
          notes?: string;
          follow_up_date?: string | null;
          subject?: string | null;
          recipient?: string | null;
          delivery_status?: DeliveryStatus | null;
          provider?: CommunicationProvider | null;
          provider_message_id?: string | null;
          delivery_error?: string | null;
          sent_at?: string | null;
          idempotency_key?: string | null;
          created_by?: string | null;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      create_studio: {
        Args: {
          studio_name: string;
          studio_slug: string;
        };
        Returns: string;
      };
      get_user_studios: {
        Args: Record<PropertyKey, never>;
        Returns: string[];
      };
      has_role_on_studio: {
        Args: {
          check_studio_id: string;
          required_roles: UserRole[];
        };
        Returns: boolean;
      };
      register_customer_access_request: {
        Args: {
          p_requested_artist_name: string;
          p_genre?: string | null;
          p_phone?: string | null;
          p_notes?: string | null;
        };
        Returns: string;
      };
      submit_studio_access_request: {
        Args: {
          p_studio_id: string;
          p_artist_id: string | null;
          p_requested_artist_name?: string | null;
          p_genre?: string | null;
          p_phone?: string | null;
          p_notes?: string | null;
        };
        Returns: string;
      };
      approve_studio_access_request: {
        Args: {
          p_request_id: string;
          p_target_artist_id?: string | null;
        };
        Returns: boolean;
      };
      revoke_customer_studio_access: {
        Args: {
          p_studio_id: string;
          p_artist_id: string;
          p_notes?: string | null;
        };
        Returns: boolean;
      };
      record_invoice_payment: {
        Args: {
          p_invoice_id: string;
          p_amount: number;
          p_method: PaymentMethod;
          p_provider?: PaymentProvider;
          p_provider_order_id?: string | null;
          p_provider_payment_id?: string | null;
          p_reference?: string | null;
          p_notes?: string | null;
          p_paid_at?: string | null;
        };
        Returns: Json;
      };
      cancel_customer_booking: {
        Args: {
          p_booking_id: string;
        };
        Returns: boolean;
      };
      update_staff_member_role: {
        Args: {
          p_studio_id: string;
          p_membership_id: string;
          p_new_role: UserRole;
        };
        Returns: boolean;
      };
    };
    Enums: {
      user_role: UserRole;
      booking_status: BookingStatus;
      project_status: ProjectStatus;
      invoice_status: InvoiceStatus;
    };
    CompositeTypes: Record<string, never>;
  };
}
