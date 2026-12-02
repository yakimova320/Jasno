import { zodResolver } from '@hookform/resolvers/zod';
import { AddressPartsSchema } from '@jasno/shared';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { applyServerError } from '../forms/serverErrors';
import { useCabinetQuery, useUpdateProfileMutation } from '../store/api';
import { FormError, SubmitButton, TextField } from './form';
import { t } from '../i18n';

/**
 * KORR 02.12 (#202): адрес проживания не спрашивается при регистрации.
 * Он нужен только для шапки черновика: спрашиваем его здесь, перед первым черновиком, и сохраняем в профиль.
 * true — адрес есть, false — нет, null — кабинет ещё грузится.
 */
export function useHasSenderAddress(): boolean | null {
  const cabinet = useCabinetQuery();
  if (!cabinet.data?.profile) return null;
  return !!cabinet.data.profile.address;
}

type AddressForm = z.input<typeof AddressPartsSchema>;
const FIELDS = ['street', 'postalCode', 'city'] as const;

/** Карточка «Ваш адрес для письма». Ничего не показывает, если адрес уже есть. */
export function SenderAddressCard() {
  const has = useHasSenderAddress();
  const [updateProfile] = useUpdateProfileMutation();
  const [formError, setFormError] = useState<string | null>(null);
  const form = useForm<AddressForm, unknown, z.output<typeof AddressPartsSchema>>({
    resolver: zodResolver(AddressPartsSchema),
    mode: 'onTouched',
    defaultValues: { street: '', postalCode: '', city: '' },
  });
  const { errors, isSubmitting } = form.formState;
  if (has !== false) return null;

  const submit = form.handleSubmit(async (values) => {
    setFormError(null);
    try {
      // сервер собирает строку адреса из частей; кэш кабинета обновится по тегу Cabinet
      await updateProfile(values).unwrap();
    } catch (err) {
      setFormError(applyServerError(err, form.setError, FIELDS, 'profile.'));
    }
  });

  return (
    <section className="card stack" aria-labelledby="sender-address-title" data-testid="sender-address">
      <div className="stack-s">
        <h2 id="sender-address-title">{t('Ваш адрес для письма')}</h2>
        <p className="small text-2" style={{ margin: 0 }}>
          {t('Ведомству нужен адрес отправителя: он стоит в шапке письма. Сохраним его в профиле, второй раз спрашивать не будем.')}
        </p>
      </div>
      <form className="stack-s" onSubmit={submit} noValidate>
        <TextField id="sa-street" label={t('Улица и номер дома')} autoComplete="address-line1" registration={form.register('street')} error={errors.street} />
        <div className="address-row">
          <TextField
            id="sa-zip"
            label={t('Индекс')}
            autoComplete="postal-code"
            inputMode="numeric"
            maxLength={5}
            registration={form.register('postalCode')}
            error={errors.postalCode}
          />
          <TextField id="sa-city" label={t('Город')} autoComplete="address-level2" registration={form.register('city')} error={errors.city} />
        </div>
        <FormError message={formError} />
        <SubmitButton submitting={isSubmitting} busyText={t('Сохраняем…')} className="btn btn--secondary">
          {t('Сохранить адрес')}
        </SubmitButton>
      </form>
    </section>
  );
}
