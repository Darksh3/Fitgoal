export interface Food {
  name: string
  quantity: string
  calories: number
  protein?: number | string
  carbs?: number | string
  fats?: number | string
}

export interface Supplement {
  name: string
  quantity?: string
  portion?: string
  calories: number | string
  protein: number | string
  carbs: number | string
  fats?: number | string
  fat?: number | string
  timing?: string
  benefits?: string
}

export interface Meal {
  name: string
  time: string
  foods: (string | Food)[]
  calories: string
  totalCalories?: number | string
  macros: {
    protein: string
    carbs: string
    fats: string
  }
  macroCredit?: {
    calories: number
    protein: number
    carbs: number
    fats: number
  }
}

export interface DietPlan {
  title: string
  calories: string
  protein: string
  carbs: string
  fats: string
  meals: Meal[]
  supplements?: Supplement[]
  tips?: string[]
  totalDailyCalories?: string
  totalProtein?: string
  totalCarbs?: string
  totalFats?: string
}

export interface UserData {
  dietPlan?: DietPlan
  workoutPlan?: any
  quizData?: any
}

export interface QuizData {
  name: string
  age: number
  gender: string
  currentWeight: number
  height: number
  goal: string
  bodyType: string
  trainingDaysPerWeek: number
  experience: string
  workoutTime: string
  waterIntake: string
  dietPreferences: string
  allergyDetails: string
  wantsSupplement: string
  supplementType?: string
  // </CHANGE>
  completedAt: string
  createdAt: string
}
