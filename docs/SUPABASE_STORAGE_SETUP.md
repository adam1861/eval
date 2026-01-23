# Supabase Storage Setup for Profile Photos

## Overview
This guide explains how to configure Supabase Storage for the profile photo upload feature.

## Prerequisites
- Access to your Supabase project dashboard
- Supabase service role key configured in environment variables

## Steps to Configure Storage

### 1. Create the Storage Bucket

1. Log in to your [Supabase Dashboard](https://app.supabase.com/)
2. Select your EFAIX project
3. Navigate to **Storage** in the left sidebar
4. Click **Create a new bucket**
5. Configure the bucket:
   - **Name**: `EFAIX-artifacts`
   - **Public bucket**: ✅ **Enable** (required for profile photos to be accessible via public URLs)
   - **File size limit**: Optional (recommended: 5MB to match backend validation)
   - **Allowed MIME types**: Optional (recommended: `image/jpeg`, `image/png`, `image/gif`, `image/webp`)
6. Click **Create bucket**

### 2. Verify Bucket Configuration

After creating the bucket, verify the settings:

1. Click on the `EFAIX-artifacts` bucket
2. Go to **Policies** tab
3. Ensure **Public bucket** is enabled
4. The RLS policies from `schema.sql` should automatically apply:
   - `EFAIX_profile_photo_insert` - Users can upload their own photos
   - `EFAIX_profile_photo_select` - Authenticated users can view all profile photos
   - `EFAIX_profile_photo_delete` - Users can delete their own photos

### 3. Test the Configuration

Test that the bucket is working:

1. Try uploading a file manually through the Supabase dashboard
2. Verify you can access the file via the public URL:
   ```
   https://[your-project].supabase.co/storage/v1/object/public/EFAIX-artifacts/test.jpg
   ```
3. Try uploading a profile photo from the EFAIX Settings page

## Environment Variables

Ensure these environment variables are set in your deployment:

```bash
SUPABASE_URL=https://[your-project].supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key
SUPABASE_PUBLISHABLE_KEY=your_publishable_key  # For frontend
EFAIX_STORAGE_BUCKET=EFAIX-artifacts
```

## Troubleshooting

### Error: "Storage not configured"
- **Cause**: Missing Supabase environment variables
- **Solution**: Verify `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are set

### Error: "Failed to upload photo: 404"
- **Cause**: Storage bucket doesn't exist
- **Solution**: Create the `EFAIX-artifacts` bucket following steps above

### Error: "Failed to upload photo: 403"
- **Cause**: Service role key doesn't have permission, or bucket is not public
- **Solution**: 
  1. Verify the service role key is correct
  2. Enable "Public bucket" in bucket settings
  3. Check that RLS policies are applied

### Error: "CORS policy" errors
- **Cause**: CORS headers not configured properly
- **Solution**: This should be handled by the backend middleware. If persists, check:
  1. `EFAIX_CORS_ORIGINS` environment variable includes your frontend domain
  2. Backend server is running and accessible

### Photos upload but don't display
- **Cause**: Bucket is not public, or URL is incorrect
- **Solution**:
  1. Enable "Public bucket" in Supabase dashboard
  2. Verify the photo URL format: `https://[project].supabase.co/storage/v1/object/public/EFAIX-artifacts/profiles/[user-id]/photo.[ext]`

## File Structure

Profile photos are stored in the following structure:
```
EFAIX-artifacts/
└── profiles/
    └── [user-id]/
        └── photo.[jpg|png|gif|webp]
```

Each user can have one profile photo, which is automatically replaced when a new photo is uploaded.

## Security Notes

1. **Public Access**: The bucket must be public for profile photos to be displayed in the app
2. **RLS Policies**: Database-level policies ensure users can only upload/delete their own photos
3. **File Validation**: The backend validates file types and sizes before upload
4. **Service Role**: The backend uses the service role key to upload files, bypassing RLS for upload reliability

## Manual SQL Setup (Alternative)

If you prefer to create the bucket via SQL (requires database access):

```sql
-- Note: This may not work in all Supabase versions
-- Manual bucket creation through dashboard is recommended

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'EFAIX-artifacts',
  'EFAIX-artifacts',
  true,
  5242880,  -- 5MB (matches backend MAX_PROFILE_PHOTO_BYTES)
  ARRAY['image/jpeg', 'image/png', 'image/gif', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;
```

Then apply the RLS policies from `backend/supabase/schema.sql`.
