import type { DefaultValues } from 'react-hook-form';
import type { DictionaryItem, DictionarySet, EmployeeFormValues } from '@employee-registry/shared';

/**
 * Пустая анкета. Разумные значения по умолчанию — только там, где они почти
 * всегда верны (гражданство Узбекистана, бессрочный договор, полная ставка).
 */
export function emptyEmployee(dict: DictionarySet): DefaultValues<EmployeeFormValues> {
  const byCode = (name: keyof DictionarySet, code: string) => {
    const items: readonly DictionaryItem[] = dict[name];
    return items.find((i) => i.code === code && i.isActive)?.id;
  };
  const uz = byCode('countries', 'UZ');
  return {
    lastName: '',
    firstName: '',
    middleName: '',
    noMiddleName: false,
    birthDate: '',
    citizenshipId: uz,
    birthCountryId: uz,
    birthPlace: '',
    childrenCount: 0,
    pinfl: '',
    inn: '',
    document: {
      typeId: byCode('documentTypes', 'UZ_ID_CARD'),
      series: '',
      number: '',
      issueDate: '',
      expiryDate: '',
      issuedBy: '',
    },
    mobilePhone: '',
    extraPhone: '',
    personalEmail: '',
    workEmail: '',
    registrationAddress: { street: '', house: '', apartment: '', postalCode: '' },
    actualSameAsRegistration: true,
    actualAddress: null,
    employmentTypeId: byCode('employmentTypes', 'MAIN'),
    contractTypeId: byCode('contractTypes', 'INDEFINITE'),
    contractNumber: '',
    contractDate: '',
    hireDate: '',
    contractEndDate: null,
    probationMonths: 0,
    salary: '',
    workRateId: byCode('workRates', 'R100'),
    workScheduleId: byCode('workSchedules', 'FIVE_DAY'),
    managerId: null,
    statusId: byCode('employeeStatuses', 'ACTIVE'),
    dismissalDate: null,
    dismissalReasonId: null,
    education: [{ institution: '', specialty: '', diplomaNumber: '' }],
    languages: [],
    military: { statusId: null, rankId: null, ticketNumber: null },
    emergencyContacts: [{ fullName: '', phone: '' }],
    bank: { bankId: null, accountNumber: '' },
    note: '',
  };
}
