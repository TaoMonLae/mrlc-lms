import { useApiList } from '../../hooks/useApiList';
import { LoadError } from '../../components/ui/load-error';
import { Link } from 'react-router';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent } from '@/components/ui/card';
import { formatMoney } from '../../lib/locale';
import { useSettings } from '../../providers/SettingsProvider';
export default function FeeDiscountsPage() {
  const { systemSettings } = useSettings();
  const { data: discounts, loading, error, reload } = useApiList<any>('/api/fee-discounts');

  const currency = systemSettings.currency || 'MYR';



  const getDiscountTypeLabel = (type: string) => {
    const labels: Record<string, string> = {
      PERCENTAGE: 'Percentage',
      FIXED_AMOUNT: 'Fixed Amount',
      SIBLING_DISCOUNT: 'Sibling Discount',
      SCHOLARSHIP: 'Scholarship',
      EARLY_PAYMENT: 'Early Payment',
    };
    return labels[type] || type;
  };

  if (error) return <LoadError title="Fee Discounts" message={error} onRetry={reload} />;

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Fee Discounts</h1>
          <p className="text-sm text-muted-foreground">Add discounts and scholarships from the relevant fee structure.</p>
        </div>
        <Button render={<Link to="/fee-structures" />} nativeButton={false}>Choose structure</Button>
      </div>

      {loading ? (
        <div className="flex justify-center items-center h-64">Loading...</div>
      ) : (
        <Card>
          <CardContent className="overflow-x-auto p-0">
            {discounts.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">No discounts configured</div>
            ) : (
              <table className="finance-register">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase">Name</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase">Type</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase">Value</th>
                    <th className="px-6 py-3 text-left text-xs font-medium text-muted-foreground uppercase">Validity</th>
                    <th className="px-6 py-3 text-right text-xs font-medium text-muted-foreground uppercase">Structure</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {discounts.map(discount => (
                    <tr key={discount.id} className="hover:bg-muted/50">
                      <td className="px-6 py-4">
                        <div className="font-medium text-foreground">{discount.name}</div>
                        {discount.description && (
                          <div className="text-sm text-muted-foreground">{discount.description}</div>
                        )}
                      </td>
                      <td data-label="Type" className="px-6 py-4">
                        <Badge variant="outline">{getDiscountTypeLabel(discount.discountType)}</Badge>
                      </td>
                      <td data-label="Value" className="px-6 py-4">
                        {discount.discountType === 'PERCENTAGE' ? (
                          <span>{discount.value}%</span>
                        ) : (
                          <span>{formatMoney(discount.value, discount.feeStructure.currency || currency)}</span>
                        )}
                      </td>
                      <td data-label="Validity" className="px-6 py-4 text-sm text-muted-foreground">
                        {new Date(discount.validFrom).toLocaleDateString()} - {discount.validTo ? new Date(discount.validTo).toLocaleDateString() : 'Ongoing'}
                      </td>
                      <td className="px-6 py-4 text-right">
                        <Link className="font-medium text-primary hover:underline" to={`/fee-structures/${discount.feeStructureId}?tab=discounts`}>
                          {discount.feeStructure.name}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
