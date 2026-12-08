import React, { useEffect, useId, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as z from 'zod';
import { ImageIcon, Loader2, Trash2, UploadCloud } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { authHeaders } from '../../lib/api';
import { useSettings } from '../../providers/SettingsProvider';
import { FieldError, SettingsPanelHeader, SettingsSaveBar } from './SettingsPanel';

const HEX_COLOUR = /^#[0-9a-f]{6}$/i;
const MAX_ASSET_BYTES = 5 * 1024 * 1024;

const brandingSchema = z.object({
  primaryColor: z.string().regex(HEX_COLOUR, 'Use a six-digit colour code such as #19324D'),
  darkModeDefault: z.boolean(),
  reportHeaderStyle: z.enum(['standard', 'minimal', 'elegant']),
});

type FormValues = z.infer<typeof brandingSchema>;
type AssetKind = 'logo' | 'signature' | 'hero';

const ASSET_RULES: Record<AssetKind, { types: Record<string, string>; hint: string }> = {
  logo: {
    types: { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif' },
    hint: 'PNG, JPG, WEBP or GIF, up to 5 MB. A square logo on a transparent background prints best.',
  },
  signature: {
    types: { 'image/png': 'png' },
    hint: 'Transparent PNG, up to 5 MB. Printed above the principal’s line on reports.',
  },
  hero: {
    types: { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' },
    hint: 'Wide photo such as 1600 × 900. PNG, JPG or WEBP, up to 5 MB.',
  },
};

const HEADER_LAYOUTS: Array<{ value: FormValues['reportHeaderStyle']; label: string }> = [
  { value: 'standard', label: 'Standard: logo beside the school name' },
  { value: 'minimal', label: 'Minimal: small centred logo and name' },
  { value: 'elegant', label: 'Centred: large logo above the school name' },
];

function AssetField({ kind, label, url, uploading, disabled, onPick, onRemove, wide }: {
  kind: AssetKind;
  label: string;
  url: string | null;
  uploading: boolean;
  disabled: boolean;
  onPick: (file: File) => void;
  onRemove: () => void;
  wide?: boolean;
}) {
  const inputId = useId();
  const hintId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const rules = ASSET_RULES[kind];
  return (
    <div className="grid gap-4 py-5 first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
      <div className="flex min-w-0 items-center gap-4">
        <div className={`flex shrink-0 items-center justify-center overflow-hidden border border-border bg-muted/50 ${wide ? 'h-16 w-28' : 'size-16'}`}>
          {url
            ? <img src={url} alt={`Current ${label.toLowerCase()}`} className={wide ? 'size-full object-cover' : 'max-h-14 max-w-14 object-contain'} />
            : <ImageIcon className="size-5 text-muted-foreground" aria-hidden="true" />}
        </div>
        <div className="min-w-0">
          <Label htmlFor={inputId} className="text-sm font-semibold text-foreground">{label}</Label>
          <p id={hintId} className="mt-1 text-xs leading-5 text-muted-foreground">{url ? 'Uploaded. ' : 'Not set. '}{rules.hint}</p>
        </div>
      </div>
      <div className="flex gap-2 sm:justify-end">
        <input
          ref={inputRef}
          id={inputId}
          type="file"
          accept={Object.keys(rules.types).join(',')}
          aria-describedby={hintId}
          className="sr-only"
          tabIndex={-1}
          disabled={disabled}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (file) onPick(file);
          }}
        />
        <Button type="button" variant="outline" disabled={disabled} onClick={() => inputRef.current?.click()}>
          {uploading ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <UploadCloud className="size-4" aria-hidden="true" />}
          {uploading ? 'Uploading…' : url ? 'Replace' : 'Upload'}
        </Button>
        {url && (
          <Button type="button" variant="ghost" disabled={disabled} onClick={onRemove} aria-label={`Remove ${label.toLowerCase()}`}>
            <Trash2 className="size-4" aria-hidden="true" /> Remove
          </Button>
        )}
      </div>
    </div>
  );
}

export default function BrandingSettings() {
  const { schoolProfile, brandingSettings, updateBranding } = useSettings();
  const [assets, setAssets] = useState<Record<AssetKind, string | null>>({
    logo: brandingSettings.logoUrl,
    signature: brandingSettings.signatureUrl,
    hero: brandingSettings.loginHeroUrl,
  });
  const [uploadingAsset, setUploadingAsset] = useState<AssetKind | null>(null);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { isSubmitting, isDirty, errors },
  } = useForm<FormValues>({
    resolver: zodResolver(brandingSchema),
    defaultValues: {
      primaryColor: brandingSettings.primaryColor,
      darkModeDefault: brandingSettings.darkModeDefault,
      reportHeaderStyle: brandingSettings.reportHeaderStyle,
    },
  });

  useEffect(() => {
    reset({
      primaryColor: brandingSettings.primaryColor,
      darkModeDefault: brandingSettings.darkModeDefault,
      reportHeaderStyle: brandingSettings.reportHeaderStyle,
    });
    setAssets({ logo: brandingSettings.logoUrl, signature: brandingSettings.signatureUrl, hero: brandingSettings.loginHeroUrl });
  }, [brandingSettings, reset]);

  const assetsDirty = assets.logo !== brandingSettings.logoUrl
    || assets.signature !== brandingSettings.signatureUrl
    || assets.hero !== brandingSettings.loginHeroUrl;

  const onSubmit = async (data: FormValues) => {
    try {
      await updateBranding({ ...data, logoUrl: assets.logo, signatureUrl: assets.signature, loginHeroUrl: assets.hero });
      toast.success('Branding saved');
    } catch (error: any) {
      toast.error(error.message || 'Branding could not be saved. Try again.');
    }
  };

  const uploadAsset = async (kind: AssetKind, file: File) => {
    const rules = ASSET_RULES[kind];
    const extension = file.name.toLowerCase().split('.').pop() || '';
    const expected = rules.types[file.type];
    if (!expected || !(extension === expected || (expected === 'jpg' && extension === 'jpeg'))) {
      toast.error(kind === 'signature' ? 'The signature must be a PNG file.' : 'Choose a PNG, JPG, WEBP or GIF image.');
      return;
    }
    if (file.size > MAX_ASSET_BYTES) {
      toast.error('The image must be 5 MB or smaller.');
      return;
    }
    const body = new FormData();
    body.append('file', file);
    setUploadingAsset(kind);
    try {
      const res = await fetch('/api/settings/assets', { method: 'POST', headers: authHeaders(), body });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(payload.error || 'The image could not be uploaded.');
      if (!payload.url) throw new Error('The server did not return the uploaded image.');
      setAssets((current) => ({ ...current, [kind]: payload.url }));
      toast.success('Image uploaded. Save branding to use it.');
    } catch (error: any) {
      toast.error(error.message || 'The image could not be uploaded. Try again.');
    } finally {
      setUploadingAsset(null);
    }
  };

  const primaryColor = watch('primaryColor');
  const headerStyle = watch('reportHeaderStyle');
  const previewColour = HEX_COLOUR.test(primaryColor || '') ? primaryColor : brandingSettings.primaryColor;
  const busy = uploadingAsset !== null || isSubmitting;

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="relative">
      <SettingsPanelHeader title="Branding" description="The logo, signature and colour used on printed reports and certificates, and the picture behind the sign-in page." />

      <section aria-labelledby="branding-images" className="border-b border-border px-5 py-6 sm:px-7">
        <h3 id="branding-images" className="text-base font-semibold text-foreground">Images</h3>
        <div className="mt-5 divide-y divide-border">
          <AssetField kind="logo" label="School logo" url={assets.logo} uploading={uploadingAsset === 'logo'} disabled={busy}
            onPick={(file) => uploadAsset('logo', file)} onRemove={() => setAssets((current) => ({ ...current, logo: null }))} />
          <AssetField kind="signature" label="Stamp or signature" url={assets.signature} uploading={uploadingAsset === 'signature'} disabled={busy}
            onPick={(file) => uploadAsset('signature', file)} onRemove={() => setAssets((current) => ({ ...current, signature: null }))} />
          <AssetField kind="hero" label="Sign-in page picture" url={assets.hero} uploading={uploadingAsset === 'hero'} disabled={busy} wide
            onPick={(file) => uploadAsset('hero', file)} onRemove={() => setAssets((current) => ({ ...current, hero: null }))} />
        </div>
      </section>

      <section aria-labelledby="branding-reports" className="grid gap-6 border-b border-border px-5 py-6 sm:px-7 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <div className="space-y-5">
          <h3 id="branding-reports" className="text-base font-semibold text-foreground">Printed reports</h3>
          <div className="space-y-2">
            <Label htmlFor="report-colour">Report colour</Label>
            <div className="flex items-center gap-2">
              <input
                type="color"
                aria-label="Pick report colour"
                value={previewColour}
                onChange={(event) => setValue('primaryColor', event.target.value, { shouldDirty: true, shouldValidate: true })}
                className="h-10 w-12 shrink-0 cursor-pointer border border-border bg-card p-1"
              />
              <Input
                id="report-colour"
                {...register('primaryColor')}
                maxLength={7}
                spellCheck={false}
                className="max-w-36 font-mono uppercase"
                aria-invalid={errors.primaryColor ? true : undefined}
                aria-describedby={errors.primaryColor ? 'report-colour-error' : 'report-colour-hint'}
              />
            </div>
            <p id="report-colour-hint" className="text-xs text-muted-foreground">Used for the school name and ruled lines on reports. It does not change the app’s colours.</p>
            <FieldError id="report-colour-error" message={errors.primaryColor?.message} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="report-header-style">Header layout</Label>
            <Select value={headerStyle} onValueChange={(value) => setValue('reportHeaderStyle', value as FormValues['reportHeaderStyle'], { shouldDirty: true })}>
              <SelectTrigger id="report-header-style" className="w-full max-w-sm">
                <SelectValue>{HEADER_LAYOUTS.find((item) => item.value === headerStyle)?.label}</SelectValue>
              </SelectTrigger>
              <SelectContent>
                {HEADER_LAYOUTS.map((item) => <SelectItem key={item.value} value={item.value}>{item.label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
        </div>

        <figure className="min-w-0 border border-border bg-white p-6 text-slate-900">
          <figcaption className="sr-only">Preview of the report header</figcaption>
          <div className={headerStyle === 'standard' ? 'flex items-center gap-5' : `flex flex-col items-center text-center ${headerStyle === 'minimal' ? 'gap-2' : 'gap-4'}`}>
            {assets.logo
              ? <img src={assets.logo} alt="" className={`object-contain ${headerStyle === 'minimal' ? 'size-10' : headerStyle === 'elegant' ? 'size-20' : 'size-16'}`} />
              : <div className={`flex items-center justify-center font-bold text-white ${headerStyle === 'minimal' ? 'size-10 text-lg' : headerStyle === 'elegant' ? 'size-20 text-3xl' : 'size-16 text-2xl'}`} style={{ background: previewColour }}>{schoolProfile.name.charAt(0)}</div>}
            <div className="min-w-0">
              <p className={`font-bold uppercase tracking-wide ${headerStyle === 'minimal' ? 'text-base' : 'text-xl'}`} style={{ color: previewColour }}>{schoolProfile.name}</p>
              {schoolProfile.address && <p className="mt-1 truncate text-xs text-slate-600">{schoolProfile.address}</p>}
            </div>
          </div>
          <div className="mt-5 border-t-2" style={{ borderColor: previewColour }} />
        </figure>
      </section>

      <section aria-labelledby="branding-appearance" className="px-5 py-6 sm:px-7">
        <h3 id="branding-appearance" className="text-base font-semibold text-foreground">Appearance</h3>
        <label htmlFor="dark-mode-default" className="mt-4 flex min-h-16 max-w-2xl cursor-pointer items-center justify-between gap-5 border border-border px-4 py-3">
          <span>
            <span className="block text-sm font-semibold text-foreground">Start in dark mode</span>
            <span className="mt-1 block text-xs leading-5 text-muted-foreground">For people who have not chosen light or dark themselves. Their own choice always wins.</span>
          </span>
          <Switch id="dark-mode-default" checked={watch('darkModeDefault')} onCheckedChange={(checked) => setValue('darkModeDefault', checked, { shouldDirty: true })} />
        </label>
      </section>

      <SettingsSaveBar
        dirty={isDirty || assetsDirty}
        saving={isSubmitting}
        dirtyText={assetsDirty ? 'Uploaded or removed images are not saved yet.' : 'You have unsaved changes.'}
        cleanText="Branding is saved."
        label="Save branding"
        error={errors.primaryColor ? 'Fix the report colour to save.' : null}
      />
    </form>
  );
}
