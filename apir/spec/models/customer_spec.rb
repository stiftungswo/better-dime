# frozen_string_literal: true

require "rails_helper"

RSpec.describe Customer, type: :model do
  it { is_expected.to belong_to :rate_group }
  it { is_expected.to have_and_belong_to_many(:customer_tags).autosave(true) }

  it { is_expected.to have_many(:phones).dependent(:destroy) }
  it { is_expected.to have_many(:offers).dependent(:restrict_with_exception) }
  it { is_expected.to have_many(:projects).dependent(:restrict_with_exception) }

  it { is_expected.to validate_inclusion_of(:type).in_array(%w[Person Company]) }

  # Guards the override of the private Rails method find_sti_class.
  describe "loading records with a lowercase type" do
    let!(:company) { create(:company) }
    let!(:person) { create(:person, company: company) }

    it "stores the type in lowercase" do
      expect(described_class.order(:id).pluck(:type)).to eq %w[company person]
    end

    it "instantiates the matching subclass" do
      expect(described_class.find(company.id)).to be_an_instance_of(Company)
      expect(described_class.find(person.id)).to be_an_instance_of(Person)
      expect(company.reload.people).to contain_exactly(an_instance_of(Person))
    end
  end
end
