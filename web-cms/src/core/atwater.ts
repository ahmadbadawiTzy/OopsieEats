export interface AtwaterValidationInput {
  calories_per_100g: number;
  protein_per_100g: number;
  carbs_per_100g: number;
  fat_per_100g: number;
}

export interface AtwaterValidationResult {
  isValid: boolean;
  expectedCalories: number;
  deviationPercent: number;
  errorMessage?: string;
}

/**
 * Validates nutrition values per 100g using the Atwater formula (4P + 4C + 9F).
 * Mirrors NutritionCalculator.validateAtwater in OopsieEats mobile.
 */
export function validateAtwater(
  input: AtwaterValidationInput,
  maxDeviationPercent = 30,
): AtwaterValidationResult {
  const { calories_per_100g, protein_per_100g, carbs_per_100g, fat_per_100g } = input;

  if (
    !Number.isFinite(calories_per_100g) ||
    !Number.isFinite(protein_per_100g) ||
    !Number.isFinite(carbs_per_100g) ||
    !Number.isFinite(fat_per_100g)
  ) {
    return {
      isValid: false,
      expectedCalories: 0,
      deviationPercent: 100,
      errorMessage: 'Nilai nutrisi wajib berupa angka yang valid.',
    };
  }

  if (calories_per_100g < 0 || protein_per_100g < 0 || carbs_per_100g < 0 || fat_per_100g < 0) {
    return {
      isValid: false,
      expectedCalories: 0,
      deviationPercent: 100,
      errorMessage: 'Kalori dan makronutrisi (Protein, Karbohidrat, Lemak) tidak boleh bernilai negatif.',
    };
  }

  if (protein_per_100g + carbs_per_100g + fat_per_100g > 100.5) {
    return {
      isValid: false,
      expectedCalories: Math.round((4 * protein_per_100g + 4 * carbs_per_100g + 9 * fat_per_100g) * 10) / 10,
      deviationPercent: 100,
      errorMessage: 'Total berat makronutrisi per 100g tidak boleh melebihi 100g.',
    };
  }

  const expectedCalories = Math.round((4 * protein_per_100g + 4 * carbs_per_100g + 9 * fat_per_100g) * 10) / 10;

  if (expectedCalories === 0 && calories_per_100g === 0) {
    return {
      isValid: true,
      expectedCalories: 0,
      deviationPercent: 0,
    };
  }

  if (expectedCalories === 0 && calories_per_100g > 5) {
    return {
      isValid: false,
      expectedCalories: 0,
      deviationPercent: 100,
      errorMessage: 'Kalori tercatat lebih dari 0 kkal namun seluruh makronutrisi bernilai 0g.',
    };
  }

  const baseline = expectedCalories > 0 ? expectedCalories : 1;
  const deviationPercent = Math.round((Math.abs(calories_per_100g - expectedCalories) / baseline) * 1000) / 10;

  if (deviationPercent > maxDeviationPercent) {
    return {
      isValid: false,
      expectedCalories,
      deviationPercent,
      errorMessage: `Deviasi Atwater sebesar ${deviationPercent}% melebihi batas toleransi ${maxDeviationPercent}% (estimasi Atwater: ${expectedCalories} kkal).`,
    };
  }

  return {
    isValid: true,
    expectedCalories,
    deviationPercent,
  };
}
