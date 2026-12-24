# frozen_string_literal: true

# This code is a hot mess
# Many values are calculated dynamically but should be peristed.
# This means any change in logic might change the current balances, even if the change only affects the past.

class WorkPeriod < ApplicationRecord
  include SoftDeletable

  belongs_to :employee

  validates :beginning, :ending, :pensum, :yearly_vacation_budget, presence: true
  validates :pensum, numericality: { only_integer: true, greater_than: 0 }
  validates :beginning, timeliness: { type: :date }
  validates :ending, timeliness: { type: :date, on_or_after: :beginning }
end
