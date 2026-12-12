import type { ReactNode } from 'react';
import { SCHOOL_TIME_ZONE } from '../../../shared/schoolTime';
import { useSettings } from '../../providers/SettingsProvider';
import './printLayout.css';

interface PrintLayoutProps {
  children: ReactNode;
  title: string;
  filters?: Record<string, string>;
  preparedBy?: string;
  className?: string;
  showSignatures?: boolean;
  compactPreview?: boolean;
}

const generatedAt = new Intl.DateTimeFormat('en-GB', {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: SCHOOL_TIME_ZONE,
});

export function PrintLayout({
  children,
  title,
  filters,
  preparedBy,
  className = '',
  showSignatures = true,
  compactPreview = false,
}: PrintLayoutProps) {
  const { schoolProfile, brandingSettings } = useSettings();
  const logo = brandingSettings.pdfLogoUrl || brandingSettings.logoUrl;
  const headerStyle = brandingSettings.reportHeaderStyle || 'standard';
  const centered = headerStyle !== 'standard';
  const logoSize = headerStyle === 'minimal' ? 'size-12' : 'size-16';
  const preview = compactPreview ? 'report-preview' : 'report-sheet p-4 sm:p-6';

  return (
    <div
      className={`report-print mx-auto min-w-0 rounded-lg border border-border bg-card text-foreground ${preview} ${className}`}
      style={{ ['--report-accent' as string]: brandingSettings.primaryColor || 'var(--color-action-solid)' }}
    >
      <div
        className={`report-header mb-5 gap-4 pb-4 ${centered ? 'flex-col items-center text-center' : 'flex-wrap items-start justify-between'}`}
      >
        <div className={`flex min-w-0 items-center gap-3 ${centered ? 'flex-col' : 'sm:flex-1'}`}>
          {logo ? (
            <img src={logo} alt="" className={`${logoSize} shrink-0 object-contain`} />
          ) : (
            <div
              className={`${logoSize} flex shrink-0 items-center justify-center rounded-lg text-2xl font-bold text-white`}
              style={{ background: 'var(--report-accent)' }}
            >
              {schoolProfile.name.charAt(0)}
            </div>
          )}
          <div className="min-w-0">
            <p className={`report-school font-bold ${headerStyle === 'minimal' ? 'text-lg' : 'text-xl'}`}>
              {schoolProfile.name}
            </p>
            <p className="whitespace-pre-wrap text-sm text-muted-foreground">{schoolProfile.address}</p>
            <div
              className={`mt-1 flex flex-wrap gap-x-4 text-sm text-muted-foreground ${centered ? 'justify-center' : ''}`}
            >
              {schoolProfile.phone && <span>{schoolProfile.phone}</span>}
              {schoolProfile.email && <span>{schoolProfile.email}</span>}
            </div>
          </div>
        </div>
        <div className={centered ? '' : 'sm:text-right print:text-right'}>
          <h2 className="report-title-badge text-lg font-bold">{title}</h2>
          <p className="mt-1 text-sm text-muted-foreground">Generated {generatedAt.format(new Date())} MYT</p>
          {schoolProfile.academicYear && (
            <p className="text-sm text-muted-foreground">A.Y. {schoolProfile.academicYear}</p>
          )}
        </div>
      </div>

      {filters && Object.keys(filters).length > 0 && (
        <dl className="report-params flex flex-wrap gap-x-6 gap-y-1 border-b border-border bg-muted/40 px-4 py-3 text-sm sm:px-5">
          {Object.entries(filters).map(([key, value]) => (
            <div key={key} className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <dt className="text-muted-foreground">{key}</dt>
              <dd className="font-medium">{value}</dd>
            </div>
          ))}
        </dl>
      )}

      <div className="print-content">{children}</div>

      {showSignatures && (
        <div className="report-signatures mt-8 grid-cols-3 gap-4 text-center text-sm">
          {['Prepared by', 'Verified by', 'Principal / Administrator'].map((label, index) => (
            <div key={label}>
              <div className="mb-2 flex min-h-16 items-end justify-center border-b border-current pb-2">
                {index === 0 && preparedBy && <span className="italic">{preparedBy}</span>}
                {index === 2 &&
                  (brandingSettings.signatureUrl ? (
                    <img src={brandingSettings.signatureUrl} alt="Signature" className="h-12 object-contain" />
                  ) : (
                    <span className="italic">{schoolProfile.principalName}</span>
                  ))}
              </div>
              <p className="font-medium">{label}</p>
            </div>
          ))}
        </div>
      )}
      <p className="report-end mt-6 text-center text-xs text-muted-foreground">
        End of Report &middot; {schoolProfile.shortName} LMS
      </p>
    </div>
  );
}
