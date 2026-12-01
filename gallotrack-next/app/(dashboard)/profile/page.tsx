'use client'
import { useState, useEffect, useRef, useCallback } from 'react'
import Cropper, { type Area, type Point } from 'react-easy-crop'
import { Camera, Save, User, X, ZoomIn, ZoomOut } from 'lucide-react'
import { supabase } from '@/lib/registry'
import { Badge, Button, Input, Modal } from '@/components/ui'
import PageBanner from '@/components/layout/PageBanner'
import { formatDate, useT } from '@/lib/i18n'

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return '?'
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  const first = Array.from(parts[0])[0] ?? ''
  const last = Array.from(parts[parts.length - 1])[0] ?? ''
  return `${first}${last}`.toUpperCase() || '?'
}

export default function ProfilePage() {
  const { t, language } = useT()
  const [fullName, setFullName] = useState('')
  const [phoneNumber, setPhoneNumber] = useState('')
  const [avatarUrl, setAvatarUrl] = useState('')
  const [email, setEmail] = useState('')
  const [updatedAt, setUpdatedAt] = useState('')
  const [loading, setLoading] = useState(false)
  const [savedSuccess, setSavedSuccess] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)
  const [farmName, setFarmName] = useState('')
  const fileInputRef = useRef<HTMLInputElement>(null)
  const [imageSrc, setImageSrc] = useState<string | null>(null)
  const [crop, setCrop] = useState<Point>({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null)
  const [cropping, setCropping] = useState(false)
  const [cropError, setCropError] = useState('')

  useEffect(() => {
    async function loadProfile() {
      if (typeof window !== 'undefined') {
        const { data: { user } } = await supabase.auth.getUser()
        if (user) {
          setEmail(user.email ?? '')
          const { data: profile } = await supabase
            .from('profiles')
            .select('*')
            .eq('id', user.id)
            .single()

          const storedPrefs = (() => {
            try {
              const raw = localStorage.getItem('gallotrack_user_preferences')
              return raw ? JSON.parse(raw) : {}
            } catch { return {} }
          })()

          if (profile) {
            setFullName(storedPrefs.full_name || profile.full_name || '')
            setPhoneNumber(storedPrefs.contact_number || profile.phone_number || '')
            setAvatarUrl(profile.avatar_url || '')
            setIsAdmin(profile.is_admin === true || profile.role === 'admin')
            setFarmName(storedPrefs.farm_name || profile.farm_name || '')
            setUpdatedAt(typeof profile.updated_at === 'string' ? profile.updated_at : '')
          }
        }
      }
    }
    loadProfile()
  }, [])

  async function handleUpdateProfile(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setSavedSuccess(false)
    setSaveError('')

    try {
      if (typeof window !== 'undefined') {
        const raw = localStorage.getItem('gallotrack_user_preferences')
        const existing = raw ? JSON.parse(raw) : {}
        localStorage.setItem('gallotrack_user_preferences', JSON.stringify({
          ...existing,
          full_name: fullName,
          contact_number: phoneNumber,
          farm_name: farmName,
        }))
      }

      const { data: { user } } = await supabase.auth.getUser()
      if (user) {
        const trimmedFarmName = farmName.trim()
        const { error } = await supabase
          .from('profiles')
          .upsert({
            id: user.id,
            full_name: fullName,
            phone_number: phoneNumber,
            avatar_url: avatarUrl,
            farm_name: trimmedFarmName,
            updated_at: new Date().toISOString()
          })

        if (error) throw error

        await supabase.from('farms').upsert(
          {
            owner_id: user.id,
            farm_name: trimmedFarmName,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'owner_id' }
        )

        if (typeof window !== 'undefined') {
          localStorage.setItem('gallotrack_admin_name', fullName)
          localStorage.setItem('gallotrack_admin_phone', phoneNumber)
          if (avatarUrl) {
            localStorage.setItem('gallotrack_admin_avatar', avatarUrl)
          } else {
            localStorage.removeItem('gallotrack_admin_avatar')
          }
          window.dispatchEvent(new Event('admin-profile-update'))
        }
        setUpdatedAt(new Date().toISOString())
        setSavedSuccess(true)
        setTimeout(() => setSavedSuccess(false), 4000)
      }
    } catch (err) {
      console.error(err)
      setSaveError(err instanceof Error ? err.message : t('profile.saveFailed'))
    } finally {
      setLoading(false)
    }
  }

  const triggerFileInput = () => {
    fileInputRef.current?.click()
  }

  const onFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) {
      setCropError(t('profile.invalidImage'))
      return
    }
    e.target.value = ''
    setCropError('')
    if (imageSrc) URL.revokeObjectURL(imageSrc)
    setImageSrc(URL.createObjectURL(file))
    setCrop({ x: 0, y: 0 })
    setZoom(1)
    setCroppedAreaPixels(null)
  }

  const onCropComplete = useCallback((croppedArea: Area, croppedAreaPixels: Area) => {
    setCroppedAreaPixels(croppedAreaPixels)
  }, [])

  const closeCropper = () => {
    if (imageSrc) URL.revokeObjectURL(imageSrc)
    setImageSrc(null)
    setCrop({ x: 0, y: 0 })
    setZoom(1)
    setCroppedAreaPixels(null)
    setCropError('')
  }

  const createImage = (url: string): Promise<HTMLImageElement> =>
    new Promise((resolve, reject) => {
      const image = new Image()
      image.addEventListener('load', () => resolve(image))
      image.addEventListener('error', (error) => reject(error))
      image.src = url
    })

  const getCroppedImg = async (src: string, pixelCrop: Area, outputSize = 512): Promise<Blob> => {
    const image = await createImage(src)
    const canvas = document.createElement('canvas')
    const scaleX = image.naturalWidth / image.width
    const scaleY = image.naturalHeight / image.height
    const maxDim = Math.max(pixelCrop.width * scaleX, pixelCrop.height * scaleY)
    const size = Math.max(256, Math.min(outputSize, Math.floor(maxDim)))
    canvas.width = size
    canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas is not supported')
    ctx.drawImage(
      image,
      pixelCrop.x * scaleX,
      pixelCrop.y * scaleY,
      pixelCrop.width * scaleX,
      pixelCrop.height * scaleY,
      0,
      0,
      size,
      size
    )
    return new Promise((resolve, reject) => {
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Canvas is empty'))), 'image/jpeg', 0.92)
    })
  }

  const saveCroppedImage = async () => {
    if (!imageSrc || !croppedAreaPixels) return
    setCropping(true)
    setCropError('')
    try {
      const blob = await getCroppedImg(imageSrc, croppedAreaPixels, 512)

      const { data: { user } } = await supabase.auth.getUser()
      if (!user) throw new Error('Not authenticated')

      const fileName = `${user.id}-${Date.now()}.jpg`
      const filePath = `profiles/${fileName}`

      const { error: uploadError } = await supabase.storage
        .from('fowl-images')
        .upload(filePath, blob, {
          cacheControl: '3600',
          contentType: 'image/jpeg',
          upsert: true
        })

      if (uploadError) {
        console.error('Storage upload error:', uploadError)
        throw new Error(`Upload failed: ${uploadError.message}`)
      }

      const { data } = supabase.storage
        .from('fowl-images')
        .getPublicUrl(filePath)

      const publicImageUrl = data.publicUrl
      setAvatarUrl(publicImageUrl)

      const { error: updateError } = await supabase
        .from('profiles')
        .update({
          avatar_url: publicImageUrl,
          updated_at: new Date().toISOString()
        })
        .eq('id', user.id)

      if (updateError) {
        console.error('Profile update error:', updateError)
        throw new Error(`Failed to save profile: ${updateError.message}`)
      }

      if (typeof window !== 'undefined') {
        localStorage.setItem('gallotrack_admin_avatar', publicImageUrl)
        window.dispatchEvent(new Event('admin-profile-update'))
      }

      setUpdatedAt(new Date().toISOString())
      closeCropper()
    } catch (err) {
      console.error(err)
      setCropError(err instanceof Error ? err.message : t('profile.photoUploadFailed'))
    } finally {
      setCropping(false)
    }
  }

  const displayName = fullName.trim() || t('profile.nameFallback')
  const initials = initialsFor(fullName)
  const roleLabel = isAdmin ? t('profile.roleAdmin') : t('profile.roleOwner')
  const hasSummaryDetails = Boolean(farmName.trim() || phoneNumber.trim() || updatedAt)
  const fieldClass =
    '!border-input-border bg-background text-foreground placeholder:text-muted-foreground focus-visible:border-brand focus-visible:ring-focus-ring focus-visible:ring-offset-card min-h-11 text-sm font-semibold transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none'

  return (
    <div className="animate-fadeIn text-card-foreground mx-auto min-w-0 max-w-5xl space-y-6">
      <PageBanner
        icon={User}
        title={t('profile.title')}
        subtitle={t('profile.subtitle')}
        compact
      />

      {savedSuccess && (
        <div
          role="status"
          className="border-success/30 bg-success/10 text-success flex items-start justify-between gap-3 rounded-lg border p-4 text-sm font-semibold shadow-sm"
        >
          <p className="min-w-0 break-words">{t('profile.saved')}</p>
          <button
            type="button"
            onClick={() => setSavedSuccess(false)}
            aria-label={t('profile.dismissNotice')}
            className="hover:bg-success/10 focus-visible:ring-focus-ring focus-visible:ring-offset-card flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      {saveError && (
        <div
          role="alert"
          className="border-danger/30 bg-danger/10 text-danger flex items-start justify-between gap-3 rounded-lg border p-4 text-sm font-semibold shadow-sm"
        >
          <p className="min-w-0 break-words">{saveError}</p>
          <button
            type="button"
            onClick={() => setSaveError('')}
            aria-label={t('profile.dismissNotice')}
            className="hover:bg-danger/10 focus-visible:ring-focus-ring focus-visible:ring-offset-card flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-md transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      )}

      <div
        data-testid="profile-layout"
        className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[340px_minmax(0,1fr)] lg:items-start"
      >
        <section className="bg-card border-border min-w-0 space-y-5 rounded-lg border p-5 shadow-sm sm:p-6">
          <div className="flex flex-col items-center gap-4 text-center">
            <div
              data-testid="profile-avatar"
              aria-hidden="true"
              className="border-border bg-accent-soft text-primary flex h-24 w-24 shrink-0 items-center justify-center overflow-hidden rounded-full border text-3xl font-black shadow-sm"
            >
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <span>{initials}</span>
              )}
            </div>

            <div className="min-w-0 space-y-2">
              <h2 className="text-foreground text-lg font-extrabold break-words">
                {displayName}
              </h2>
              <Badge variant={isAdmin ? 'warning' : 'neutral'} size="sm">
                {roleLabel}
              </Badge>
            </div>

            <Button
              type="button"
              variant="primary"
              onClick={triggerFileInput}
              className="focus-visible:ring-focus-ring focus-visible:ring-offset-card min-h-11 w-full focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
            >
              <Camera className="h-4 w-4" aria-hidden="true" />
              {t('profile.changePhoto')}
            </Button>
            <input
              type="file"
              ref={fileInputRef}
              onChange={onFileSelected}
              accept="image/*"
              className="hidden"
            />
          </div>

          {hasSummaryDetails && (
            <dl className="border-border w-full min-w-0 space-y-3 border-t pt-4 text-sm">
              {farmName.trim() && (
                <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
                  <dt className="text-muted-foreground text-xs font-black tracking-widest uppercase">
                    {t('profile.farmLabel')}
                  </dt>
                  <dd className="text-foreground min-w-0 text-right font-semibold break-words">
                    {farmName.trim()}
                  </dd>
                </div>
              )}
              {phoneNumber.trim() && (
                <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-3">
                  <dt className="text-muted-foreground text-xs font-black tracking-widest uppercase">
                    {t('profile.phoneLabel')}
                  </dt>
                  <dd className="text-foreground min-w-0 text-right font-semibold break-words">
                    {phoneNumber.trim()}
                  </dd>
                </div>
              )}
              {updatedAt && (
                <div
                  data-testid="profile-last-updated"
                  className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-start gap-3"
                >
                  <dt className="text-muted-foreground text-xs font-black tracking-widest uppercase">
                    {t('profile.lastUpdated')}
                  </dt>
                  <dd className="text-foreground min-w-0 text-right font-semibold break-words">
                    {formatDate(updatedAt, language, {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                    })}
                  </dd>
                </div>
              )}
            </dl>
          )}
        </section>

        <form
          onSubmit={handleUpdateProfile}
          className="bg-card border-border min-w-0 space-y-6 rounded-lg border p-5 shadow-sm sm:p-6"
        >
          <div className="border-border min-w-0 border-b pb-4">
            <h2 className="text-foreground text-lg font-extrabold tracking-tight">
              {t('profile.accountInfo')}
            </h2>
            <p className="text-muted-foreground mt-1 text-sm font-semibold break-words">
              {t('profile.accountInfoDescription')}
            </p>
          </div>

          <div className="min-w-0 space-y-5">
            <div className="min-w-0 space-y-1.5">
              <label
                htmlFor="profile-email"
                className="text-foreground block text-sm font-semibold"
              >
                {t('profile.emailLabel')}
              </label>
              <Input
                id="profile-email"
                type="email"
                value={email}
                readOnly
                aria-describedby="profile-email-helper"
                className="!border-input-border !bg-muted !text-muted-foreground focus-visible:border-brand focus-visible:ring-focus-ring focus-visible:ring-offset-card min-h-11 text-sm font-semibold focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
              />
              <p
                id="profile-email-helper"
                className="text-muted-foreground text-xs font-semibold leading-relaxed break-words"
              >
                {t('profile.emailHelper')}
              </p>
            </div>

            <div className="min-w-0 space-y-1.5">
              <label
                htmlFor="full-account-name"
                className="text-foreground block text-sm font-semibold"
              >
                {t('profile.fullNameLabel')}
              </label>
              <Input
                id="full-account-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                autoComplete="name"
                required
                className={fieldClass}
              />
            </div>

            <div className="min-w-0 space-y-1.5">
              <label
                htmlFor="contact-communication-number"
                className="text-foreground block text-sm font-semibold"
              >
                {t('profile.phoneFieldLabel')}
              </label>
              <Input
                id="contact-communication-number"
                type="text"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(e.target.value)}
                autoComplete="tel"
                required
                className={fieldClass}
              />
            </div>

            <div className="min-w-0 space-y-1.5">
              <label
                htmlFor="farm-hub-name"
                className="text-foreground block text-sm font-semibold"
              >
                {t('profile.farmNameLabel')}
              </label>
              <Input
                id="farm-hub-name"
                type="text"
                value={farmName}
                onChange={(e) => setFarmName(e.target.value)}
                maxLength={80}
                placeholder={t('profile.farmNamePlaceholder')}
                autoComplete="organization"
                className={fieldClass}
              />
            </div>
          </div>

          <div className="border-border flex flex-col gap-3 border-t pt-5 sm:flex-row sm:items-center sm:justify-end">
            <Button
              type="submit"
              variant="primary"
              loading={loading}
              className="focus-visible:ring-focus-ring focus-visible:ring-offset-card min-h-11 w-full sm:w-auto sm:min-w-48 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
            >
              {!loading && <Save className="h-4 w-4" aria-hidden="true" />}
              {loading ? t('common.saving') : t('profile.saveChanges')}
            </Button>
          </div>
        </form>
      </div>

      {/* IMAGE CROPPER MODAL */}
      {imageSrc && (
        <Modal
          open
          onClose={closeCropper}
          title={t('profile.cropTitle')}
          description={t('profile.cropDescription')}
          className="max-w-lg"
        >
          <div className="bg-foreground relative h-72 w-full overflow-hidden rounded-md">
            <Cropper
              image={imageSrc}
              crop={crop}
              zoom={zoom}
              aspect={1}
              cropShape="round"
              showGrid={false}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onCropComplete={onCropComplete}
            />
          </div>

          <div className="flex items-center space-x-3 px-1">
            <ZoomIn size={18} className="text-muted-foreground" aria-hidden="true" />
            <input
              type="range"
              min={1}
              max={3}
              step={0.01}
              value={zoom}
              aria-label={t('profile.zoomLabel')}
              onChange={(e) => setZoom(Number(e.target.value))}
              className="accent-brand min-h-11 w-full cursor-pointer"
            />
            <ZoomOut size={18} className="text-muted-foreground" aria-hidden="true" />
          </div>

          {cropError && <p role="alert" className="text-danger text-center text-sm font-bold">{cropError}</p>}

          <div className="flex flex-col gap-3 sm:flex-row">
            <Button
              type="button"
              variant="secondary"
              onClick={closeCropper}
              className="focus-visible:ring-focus-ring focus-visible:ring-offset-card min-h-11 flex-1 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
            >
              {t('common.cancel')}
            </Button>
            <Button
              type="button"
              variant="primary"
              onClick={saveCroppedImage}
              loading={cropping}
              className="focus-visible:ring-focus-ring focus-visible:ring-offset-card min-h-11 flex-1 focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
            >
              {cropping ? t('profile.uploading') : t('profile.cropSave')}
            </Button>
          </div>
        </Modal>
      )}
    </div>
  )
}
